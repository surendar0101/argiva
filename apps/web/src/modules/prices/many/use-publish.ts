/** The confirm sheet of Change many: what it sends, and what each answer does to the screen. */
import { useRef, useState } from 'react';
import { plural } from '../../../components/admin/prices/price-cells';
import { keyOf } from '../../../components/admin/prices/types';
import { newToken } from '../../../lib/new-token';
import type { PriceDesk } from '../desk';
import type { PublishRow } from '../rate/rows';
import { newJob, send, type Job, type Skipped } from '../send';
import { publishRow, toPublish, type RowView } from './rows';
import type { Many } from './use-many';

export interface Result {
  text: string;
  skipped: Skipped[];
}

export function usePublish(desk: PriceDesk, many: Many, onFinished: () => void) {
  const manager = desk.role === 'manager';
  const verb = manager ? 'Sent' : 'Published';
  /** The publish being confirmed, with the rows and words as they were when the sheet opened. */
  const [asking, setAsking] = useState<{ job: Job; views: RowView[]; change: string | null } | null>(null);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const tokens = useRef(new Map<string, string>());
  /** A Manager's prices are grouped as one batch until they have all gone. */
  const batch = useRef<string | null>(null);
  const inFlight = useRef(false);
  /** What to say if the sheet is closed with something not sent. */
  const unfinished = useRef<string | null>(null);

  function open(views: RowView[], change: string | null) {
    const sending = toPublish(views);
    if (!sending.length || inFlight.current) return;
    setProgress(0);
    setResult(null);
    many.setNotice(null);
    unfinished.current = null;
    const batchId = manager ? (batch.current ??= newToken()) : undefined;
    setAsking({ job: newJob(sending.map(publishRow), [], batchId), views, change });
  }

  /** A part went through: its rows leave the list, unticked; those left out keep what was typed. */
  function wentThrough(job: Job, rows: PublishRow[]) {
    const gone = new Set(rows.map((row) => keyOf(row.target)));
    const skipped = new Set(job.skipped.map((row) => keyOf(row.target)));
    many.setData((now) => now && { ...now, rows: now.rows && now.rows.filter((row) => !gone.has(keyOf(row.target))) });
    many.setTicks((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !gone.has(key))));
    many.setTyped((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !gone.has(key) || skipped.has(key))));
    setProgress(job.sent);
  }

  async function finished(job: Job) {
    const left = job.skipped.length;
    const text = left
      ? `${verb} ${job.done}. ${left} ${left === 1 ? 'was' : 'were'} left out. Check ${left === 1 ? 'it' : 'them'}.`
      : manager
        ? `Sent ${job.done} for approval`
        : `Published ${plural(job.done, 'price', 'prices')}`;
    setAsking(null);
    setResult({ text, skipped: job.skipped });
    onFinished();
    many.setAmount('');
    many.setFrom(null);
    batch.current = null;
    await many.load();
  }

  async function confirm(job: Job, sheetToken: string): Promise<string | void> {
    inFlight.current = true;
    const answer = await send(desk, job, sheetToken, tokens.current, (rows) => wentThrough(job, rows));
    inFlight.current = false;
    if (answer === null) return finished(job);
    const rest = job.total - job.sent;
    const partial = job.sent ? `${verb} ${job.done}. ` : '';
    if (answer === 'lost') {
      // No answer is not a refusal: the call may have done its work.
      unfinished.current = `${partial}No answer came for the last send.`;
      const unsure = job.sent
        ? `No answer came for the rest, so some of the ${rest} may have gone through.`
        : 'No answer came, so it may or may not have gone through.';
      return `${partial}${unsure} Try again; nothing is ${manager ? 'sent' : 'published'} twice.`;
    }
    const notSent = `${rest} ${rest === 1 ? 'was' : 'were'} not sent.`;
    // The batch can take no more: trying it again would only be refused again.
    if ('clashes' in answer || answer.reason === 'stale') {
      setAsking(null);
      if (job.skipped.length) setResult({ text: '', skipped: job.skipped });
      batch.current = null;
      many.setNotice(`${partial}${notSent} ${answer.message}`);
      await many.load();
      return;
    }
    if (answer.reason === 'signed_out') {
      unfinished.current = `${partial}${notSent}`;
      return `${partial}Sign in in another tab to ${manager ? 'send' : 'publish'}. Your ${plural(rest, 'price is', 'prices are')} kept.`;
    }
    unfinished.current = `${partial}${notSent} ${answer.message}`;
    return partial ? unfinished.current : answer.message;
  }

  function close() {
    if (!asking || inFlight.current) return;
    const { job } = asking;
    setAsking(null);
    if (job.skipped.length) setResult({ text: '', skipped: job.skipped });
    if (job.tried) {
      many.setNotice(unfinished.current);
      void many.load();
    }
  }

  return { asking, progress, result, open, confirm, close };
}
