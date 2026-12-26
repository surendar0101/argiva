/** The confirm sheet of a rate change: what it sends, and what each answer does to the screen. */
import { useRef, useState } from 'react';
import { plural } from '../../../components/admin/prices/price-cells';
import { keyOf } from '../../../components/admin/prices/types';
import { newToken } from '../../../lib/new-token';
import type { RateClash } from '../../../server/admin/rate-change';
import type { PriceDesk } from '../desk';
import { publishRow, toPublish, type Chip, type PublishRow, type RowView } from './rows';
import { newJob, send, type Job, type Skipped } from '../send';
import { addSent, ratesKey, strandedLine } from './sent';
import { approved, type Review } from './use-review';
import type { Work } from './use-work';

export const RATE_SAVED = 'The new rate is now saved. Review the rest and send them again.';
const REST_FIRST = ' Send the rest before changing the rate.';
const NO_ANSWER = 'No answer came, so it may or may not have gone through.';
const TRY_AGAIN = ' Try again; nothing is sent twice.';

export interface Result {
  text: string;
  skipped: Skipped[];
}

export interface Says {
  notice: (text: string | null) => void;
  result: (result: Result | null) => void;
  clashes: (clashes: RateClash[]) => void;
  chip: (chip: Chip) => void;
  auto: (count: number) => void;
}

const without = <T>(all: Record<string, T>, keys: Set<string>) => Object.fromEntries(Object.entries(all).filter(([key]) => !keys.has(key)));

export function usePublish({ desk, work, review, says }: { desk: PriceDesk; work: Work; review: Review; says: Says }) {
  const manager = desk.role === 'manager';
  /** The publish being confirmed, with the rows as they were when the sheet opened. */
  const [asking, setAsking] = useState<{ job: Job; views: RowView[]; stranded: string | null } | null>(null);
  const [progress, setProgress] = useState(0);
  const tokens = useRef(new Map<string, string>());
  /** A Manager's batch without rates, only to group its prices. */
  const plain = useRef<string | null>(null);
  /** The rows this sheet's calls have recorded as sent with a rate. */
  const recordedNow = useRef<string[]>([]);
  /** Rows are on their way: the sheet may not be closed or replaced meanwhile. */
  const inFlight = useRef(false);

  function batchId(): string | undefined {
    if (!manager) return undefined;
    if (!work.proposed.length) return (plain.current ??= newToken());
    return work.batchFor(work.proposed);
  }

  function open(views: RowView[]) {
    const sending = toPublish(views);
    if (!sending.length || inFlight.current) return;
    setProgress(0);
    recordedNow.current = [];
    says.result(null);
    says.notice(null);
    setAsking({
      job: newJob(sending.map(publishRow), work.proposed, batchId()),
      views,
      stranded: strandedLine(work.sent, work.proposed),
    });
  }

  /** A part went through: its rows leave the list, and those left out need a fresh tick. */
  function wentThrough(job: Job, rows: PublishRow[]) {
    const gone = new Set(rows.map((row) => keyOf(row.target)));
    const skipped = new Set(job.skipped.map((row) => keyOf(row.target)).filter((key) => gone.has(key)));
    review.setData((now) => now && { ...now, rows: now.rows && now.rows.filter((row) => !gone.has(keyOf(row.target))) });
    const ticks = (all: Record<string, boolean>) => ({
      ...without(all, gone),
      ...Object.fromEntries([...skipped].map((key) => [key, false])),
    });
    work.setTicks(ticks);
    work.unsee(gone);
    const recorded = manager && job.proposed.length ? [...gone].filter((key) => !skipped.has(key)) : [];
    // A recorded row may have to be sent again at another rate, with the price chosen for it.
    work.setChoices((all) => without(all, new Set([...gone].filter((key) => !recorded.includes(key)))));
    // With every row left out, no rate was asked for.
    if (recorded.length) {
      work.remember(job.proposed, job.batchId!);
      work.setSent((now) => addSent(now, job.proposed, recorded));
      recordedNow.current.push(...recorded);
    }
    setProgress(job.sent);
  }

  /** Every row went: only the unticks, and what was left out, stay on. */
  async function finished(job: Job) {
    const left = job.skipped.length;
    const verb = manager ? 'Sent' : 'Published';
    const text = left
      ? `${verb} ${job.done}. ${left} ${left === 1 ? 'was' : 'were'} left out. Check ${left === 1 ? 'it' : 'them'}.`
      : manager
        ? `Sent ${job.done} for approval`
        : `Published ${plural(job.done, 'price', 'prices')}`;
    setAsking(null);
    says.result({ text, skipped: job.skipped });
    work.settle(manager ? [...work.sentKeys, ...recordedNow.current] : []);
    work.setTyped({});
    work.setProposed([]);
    work.setBasis(null);
    plain.current = null;
    says.auto(0);
    work.setStep(left ? 2 : 1);
    review.drop();
    await review.load([]);
  }

  async function confirm(job: Job, sheetToken: string): Promise<string | void> {
    inFlight.current = true;
    const answer = await send(desk, job, sheetToken, tokens.current, (rows) => wentThrough(job, rows));
    inFlight.current = false;
    if (answer === null) return finished(job);
    const rest = job.total - job.sent;
    const partial = job.sent ? `${manager ? 'Sent' : 'Published'} ${job.done}. ` : '';
    // A reopened sheet starts from nothing sent, though an earlier one sent a part at these rates.
    const earlier = work.sent.some((one) => one.keys.length && ratesKey(one.proposed) === ratesKey(job.proposed));
    const restFirst = job.proposed.length && (job.sent || earlier) ? REST_FIRST : '';
    if (answer === 'lost' && manager && job.proposed.length) work.mayHaveSent(job.proposed, job.batchId!);
    const notSent = `${rest} ${rest === 1 ? 'was' : 'were'} not sent.`;
    const leftOut = () => says.result(job.skipped.length ? { text: '', skipped: job.skipped } : null);

    if (answer !== 'lost' && 'clashes' in answer) {
      const saved = approved(answer.clashes, job.proposed);
      setAsking(null);
      leftOut();
      work.setProposed([]);
      if (saved) {
        // Saved now: what was chosen for the sent rows is done with.
        const done = new Set(Object.keys(work.choicesOf(work.choices, true)));
        work.setChoices((all) => without(all, done));
        work.setSent([]);
        says.notice(`${partial}${RATE_SAVED}`);
      } else {
        says.notice(partial ? `${partial}${notSent}${restFirst}` : null);
        says.clashes(answer.clashes);
        work.setStep(1);
      }
      review.drop();
      await review.load([]);
      return;
    }
    // The batch can take no more: trying it again would only be refused again.
    if (answer !== 'lost' && answer.reason === 'stale') {
      setAsking(null);
      leftOut();
      const asked = work.forgetBatch(job.batchId!) ?? job.proposed;
      plain.current = null;
      // What was sent at any of its rates, and no other, went with it.
      work.setSent((now) => now.filter((one) => !one.proposed.every((rate) => asked.some((other) => ratesKey([other]) === ratesKey([rate])))));
      says.notice(`${partial}${answer.message}`);
      await review.load(job.proposed);
      return;
    }
    if (answer !== 'lost' && answer.reason === 'signed_out') {
      return `${partial}Sign in in another tab to ${manager ? 'send' : 'publish'}. Your ${plural(rest, 'price is', 'prices are')} kept.${restFirst}`;
    }
    if (answer === 'lost') {
      const unsure = partial ? `${partial}No answer came for the rest, so some of the ${rest} may have gone through.` : NO_ANSWER;
      return `${unsure}${TRY_AGAIN}${restFirst}`;
    }
    return `${partial ? `${partial}${notSent} ` : ''}${answer.message}${restFirst}`;
  }

  function close() {
    if (!asking || inFlight.current) return;
    const { job } = asking;
    setAsking(null);
    if (job.skipped.length) says.result({ text: '', skipped: job.skipped });
    if (job.tried) void review.load(work.proposed);
  }

  /** "Show" in the sheet: closed as by Go back, then the big changes. */
  function showBig() {
    if (inFlight.current) return;
    close();
    work.setStep(2);
    says.chip('big');
  }

  return { asking, progress, open, confirm, close, showBig };
}
