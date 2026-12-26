'use client';

/**
 * A rate change in three steps: 1 the rate, 2 the check, 3 publish (a Manager's: send for approval).
 * It asks only the desk, so Practice can show the same steps. The Owner's rate is saved on leaving
 * step 1; a Manager's is only proposed, and goes with the prices as one batch.
 */
import type { ThemeId } from '@argiva/design-tokens';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { plural } from '../../../components/admin/prices/price-cells';
import { keyOf, type CategoryChoice } from '../../../components/admin/prices/types';
import { ConfirmSheet } from '../../../components/admin/price-sheets/confirm-sheet';
import { LeaveGuard } from '../../../components/admin/price-sheets/leave-guard';
import { WhySheet } from '../../../components/admin/price-sheets/why-sheet';
import { newToken } from '../../../lib/new-token';
import type { ReviewRow } from '../../../server/admin/price-review';
import type { ProposedRate, RateClash } from '../../../server/admin/rate-change';
import type { PriceDesk, SilverRate } from '../desk';
import { CheckStep } from './check-step';
import { readKept, writeKept } from './kept';
import { LeaveSheet } from './leave-sheet';
import { Outcome } from './outcome';
import { publishLines } from './publish-lines';
import { RateStep, readRate } from './rate-step';
import { defaultChoice, defaultTick, publishRow, toPublish, viewOf, type Chip, type RowView } from './rows';
import { newJob, send, type Job, type Skipped } from './send';
import { StepBar } from './step-bar';
import styles from './rate.module.css';

const RATE_SAVED = 'The new rate is now saved. Review the rest and send them again.';
const NO_READ = 'Could not load the review.';

const connection = (changed: () => void) => {
  window.addEventListener('online', changed);
  window.addEventListener('offline', changed);
  return () => {
    window.removeEventListener('online', changed);
    window.removeEventListener('offline', changed);
  };
};

/** Every clash is the very rate that was proposed: it has been approved meanwhile. */
const approved = (clashes: RateClash[], proposed: ProposedRate[]) =>
  proposed.length > 0 &&
  clashes.every(
    (clash) =>
      clash.rateChanged &&
      proposed.some((rate) => rate.silverCategoryId === clash.silverCategoryId && rate.ratePaisePerGram === clash.ratePaisePerGram),
  );

/** Sets a row's choice, or forgets it when it is what the row starts with. */
function override<T>(all: Record<string, T>, key: string, value: T, start: T): Record<string, T> {
  const next = { ...all, [key]: value };
  if (value === start) delete next[key];
  return next;
}

interface Data {
  categories: SilverRate[];
  rows: ReviewRow[];
  gstOn: boolean;
}
interface Result {
  text: string;
  skipped: Skipped[];
}

export function RateChange({ desk, lookId, shopCategories }: { desk: PriceDesk; lookId: ThemeId; shopCategories: CategoryChoice[] }) {
  const router = useRouter();
  const manager = desk.role === 'manager';
  const offline = !useSyncExternalStore(connection, () => navigator.onLine, () => true);
  const [start] = useState(() => readKept(desk.space, desk.person));
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(start?.step ?? 1);
  const [typed, setTyped] = useState(start?.typed ?? {});
  const [proposed, setProposed] = useState(start?.proposed ?? []);
  const [ticks, setTicks] = useState(start?.ticks ?? {});
  const [choices, setChoices] = useState(start?.choices ?? {});
  const [clashes, setClashes] = useState<RateClash[]>([]);
  const [chip, setChip] = useState<Chip>('all');
  const [auto, setAuto] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [saving, setSaving] = useState(false);
  /** The publish being confirmed, with the rows as they were when the sheet opened. */
  const [asking, setAsking] = useState<{ job: Job; views: RowView[] } | null>(null);
  const job = asking?.job ?? null;
  const [progress, setProgress] = useState(0);
  const [why, setWhy] = useState<RowView | null>(null);

  const batch = useRef(start?.batch ?? null);
  const tokens = useRef(new Map<string, string>());
  const rateToken = useRef<{ rates: string; token: string } | null>(null);
  const reads = useRef(0);
  /** Rows are on their way: the sheet may not be closed or replaced meanwhile. */
  const inFlight = useRef(false);
  /** What was ticked when the work was kept, checked against the first read. */
  const seen = useRef(start?.seen ?? null);

  const views = (data?.rows ?? []).map((row) => viewOf(row, ticks, choices));
  const sending = toPublish(views);

  const clear = () => {
    setTicks({});
    setChoices({});
    setTyped({});
    setProposed([]);
    batch.current = null;
  };

  /** Reads the rates and the review; with `first`, also decides which step to open. */
  const load = useCallback(
    async (asked: ProposedRate[], first = false): Promise<void> => {
      const read = ++reads.current;
      let rates = asked;
      let deciding = first;
      try {
        for (;;) {
          const [silver, review] = await Promise.all([desk.silverRates(), desk.review(rates.length ? { proposed: rates } : undefined)]);
          if (read !== reads.current) return;
          if (!silver.ok) return setFailed(silver.message);
          const categories = silver.categories.filter((category) => category.active);
          if (!review.ok) {
            if (!('clashes' in review)) return setFailed(review.message);
            // The rates proposed are no longer on top of what is saved: read again without them.
            setProposed([]);
            batch.current = null;
            if (approved(review.clashes, rates)) setNotice(RATE_SAVED);
            else {
              setClashes(review.clashes);
              setStep(1);
              deciding = false;
            }
            rates = [];
            continue;
          }
          setFailed(null);
          setData({ categories, rows: review.rows, gstOn: review.gst.enabled });
          if (!deciding) return;
          const out = review.rows.filter(defaultTick).length;
          // At proposed rates the difference is the change itself, not prices left behind.
          if (!rates.length) setAuto(out);
          const kept = seen.current;
          seen.current = null;
          if (!kept) return setStep(out ? 2 : 1);
          const changed = review.rows.filter((row) => (kept[keyOf(row.target)] ?? row.expectedVersion) !== row.expectedVersion);
          const present = new Set(review.rows.map((row) => keyOf(row.target)));
          // Ticks of prices that are no longer listed are nothing to keep.
          setTicks((all) => ({
            ...Object.fromEntries(Object.entries(all).filter(([key]) => present.has(key))),
            ...Object.fromEntries(changed.map((row) => [keyOf(row.target), false])),
          }));
          if (changed.length) {
            setNotice(`Changed meanwhile and now unticked: ${changed.map((row) => `${row.productName}, ${row.label}`).join('; ')}.`);
          }
          return;
        }
      } catch {
        if (read === reads.current) setFailed(NO_READ);
      }
    },
    [desk],
  );

  useEffect(() => {
    void Promise.resolve().then(() => load(start?.proposed ?? [], true));
  }, [load, start]);

  const work =
    Object.keys(ticks).length > 0 ||
    Object.keys(choices).length > 0 ||
    proposed.length > 0 ||
    Object.values(typed).some((text) => text.trim());
  useEffect(() => {
    // Nothing is judged before the first read, so kept work is not wiped by an empty screen.
    if (!data) return;
    writeKept(
      desk.space,
      desk.person,
      work
        ? {
            step,
            typed,
            proposed,
            ticks,
            choices,
            batch: batch.current,
            seen: Object.fromEntries(sending.map(({ key, row }) => [key, row.expectedVersion])),
          }
        : null,
    );
  });

  async function next() {
    if (!data || saving) return;
    const rates = data.categories.flatMap((category) => {
      const paise = readRate(typed[category.id] ?? '');
      return typeof paise === 'number' && paise !== category.ratePaisePerGram
        ? [{ silverCategoryId: category.id, expectedVersion: category.version, ratePaisePerGram: paise }]
        : [];
    });
    if (!rates.length) return;
    setSaving(true);
    setNotice(null);
    setResult(null);
    try {
      if (manager) {
        // A read still on its way must not put other prices over these.
        reads.current += 1;
        const review = await desk.review({ proposed: rates });
        if (!review.ok) return 'clashes' in review ? setClashes(review.clashes) : setNotice(review.message);
        setData({ ...data, rows: review.rows, gstOn: review.gst.enabled });
        setProposed(rates);
      } else {
        const key = JSON.stringify(rates);
        if (rateToken.current?.rates !== key) rateToken.current = { rates: key, token: newToken() };
        const saved = await desk.saveRates({ token: rateToken.current.token, rates });
        if (!saved.ok) return 'clashes' in saved ? setClashes(saved.clashes) : setNotice(saved.message);
        rateToken.current = null;
        setNotice('Rate saved. No price has changed yet.');
        setTyped({});
        await load([]);
      }
      // A new rate makes new prices: what was chosen for the old ones no longer holds.
      setTicks({});
      setChoices({});
      setChip('all');
      setAuto(0);
      setStep(2);
    } catch {
      setNotice('Could not send. Try again.');
    } finally {
      setSaving(false);
    }
  }

  /** A clash answered: the categories are read again, so that the next try carries the version now shown. */
  async function settle(clash: RateClash, keep: boolean) {
    if (!keep) setTyped((all) => ({ ...all, [clash.silverCategoryId]: '' }));
    await load(proposed);
    setClashes((all) => all.filter((other) => other.silverCategoryId !== clash.silverCategoryId));
  }

  function open() {
    if (!sending.length || inFlight.current) return;
    let batchId: string | undefined;
    if (manager) {
      // One batch for every chunk and retry of these rates: a second would replace the first's rate.
      const rates = JSON.stringify(proposed);
      if (batch.current?.rates !== rates) batch.current = { rates, id: newToken() };
      batchId = batch.current.id;
    }
    setProgress(0);
    setResult(null);
    setNotice(null);
    setAsking({ job: newJob(sending.map(publishRow), proposed, batchId), views });
  }

  async function confirm(job: Job, sheetToken: string): Promise<string | void> {
    inFlight.current = true;
    const answer = await send(desk, job, sheetToken, tokens.current, (rows) => {
      const gone = new Set(rows.map((row) => keyOf(row.target)));
      setData((now) => now && { ...now, rows: now.rows.filter((row) => !gone.has(keyOf(row.target))) });
      setTicks((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !gone.has(key))));
      setChoices((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !gone.has(key))));
      setProgress(job.sent);
    });
    inFlight.current = false;
    const verb = manager ? 'Sent' : 'Published';
    const rest = job.total - job.sent;
    if (answer === null) {
      const left = job.skipped.length;
      const text = left
        ? `${verb} ${job.done}. ${left} ${left === 1 ? 'was' : 'were'} left out. Check ${left === 1 ? 'it' : 'them'}.`
        : manager
          ? `Sent ${job.done} for approval`
          : `Published ${plural(job.done, 'price', 'prices')}`;
      setAsking(null);
      setResult({ text, skipped: job.skipped });
      clear();
      setAuto(0);
      setStep(left ? 2 : 1);
      await load([]);
      return;
    }
    const partial = job.sent ? `${verb} ${job.done}. ` : '';
    if (answer !== 'lost' && 'clashes' in answer) {
      const saved = approved(answer.clashes, job.proposed);
      setAsking(null);
      setProposed([]);
      batch.current = null;
      setResult(job.skipped.length ? { text: '', skipped: job.skipped } : null);
      if (saved) setNotice(`${partial}${RATE_SAVED}`);
      else {
        setNotice(partial ? `${partial}${rest} were not sent.` : null);
        setClashes(answer.clashes);
        setStep(1);
      }
      await load([]);
      return;
    }
    if (answer !== 'lost' && answer.reason === 'signed_out') {
      return `${partial}Sign in in another tab to ${manager ? 'send' : 'publish'}. Your ${plural(rest, 'price is', 'prices are')} kept.`;
    }
    // The batch can take no more: the next send starts a new one.
    if (answer !== 'lost' && answer.reason === 'stale') batch.current = null;
    if (partial) return `${partial}${rest} ${rest === 1 ? 'was' : 'were'} not sent.${answer === 'lost' ? '' : ` ${answer.message}`}`;
    return answer === 'lost' ? 'Could not send. Try again.' : answer.message;
  }

  function close(job: Job) {
    setAsking(null);
    if (job.skipped.length) setResult({ text: '', skipped: job.skipped });
    if (job.tried) void load(proposed);
  }

  /** A Manager typing again withdraws the rates proposed: the list must not show ones no longer in the box. */
  function type(id: string, text: string) {
    setTyped((all) => ({ ...all, [id]: text }));
    if (!proposed.length) return;
    setProposed([]);
    batch.current = null;
    setTicks({});
    setChoices({});
    void load([]);
  }

  const showBig = () => {
    if (inFlight.current) return;
    setAsking(null);
    setStep(2);
    setChip('big');
  };

  const used = (ids: (string | null)[], all: { id: string; name: string }[]) =>
    all.filter((item) => ids.includes(item.id)).map(({ id, name }) => ({ id, name }));
  const stale = new Set((result?.skipped ?? []).map((skipped) => keyOf(skipped.target)));
  const count = job?.total ?? sending.length;
  // After a part has gone through, the button names only what is still to go.
  const left = job ? job.total - job.sent : count;
  const label = manager ? `Send ${left} for approval` : `Publish ${plural(left, 'price', 'prices')}`;
  const busyVerb = manager ? 'Sending' : 'Publishing';

  return (
    <>
      {notice ? (
        <p role="status" className={styles.note}>
          {notice}
        </p>
      ) : null}
      {result ? (
        <Outcome
          {...result}
          onShow={() => {
            setStep(2);
            setChip('stale');
          }}
        />
      ) : null}
      {failed ? (
        <div role="alert" className={styles.note}>
          <p>{failed}</p>
          <button type="button" className={styles.button} onClick={() => {
            setFailed(null);
            void load(proposed, !data);
          }}>
            Try again
          </button>
        </div>
      ) : null}
      {!data ? (
        failed ? null : <p role="status">Loading…</p>
      ) : (
        <>
          <StepBar
            current={job ? 3 : step}
            last={manager ? 'Send' : 'Publish'}
            onStep={(to) => {
              setStep(to);
              setChip('all');
            }}
          />
          {step === 1 ? (
            <RateStep
              categories={data.categories}
              typed={typed}
              onType={type}
              clashes={clashes}
              onUse={(clash) => void settle(clash, false)}
              onKeep={(clash) => void settle(clash, true)}
              onNext={() => void next()}
              busy={saving}
              offline={offline}
              manager={manager}
            />
          ) : (
            <>
              {auto ? <p>{plural(auto, 'price no longer matches', 'prices no longer match')} your settings.</p> : null}
              <CheckStep
                views={views}
                gstOn={data.gstOn}
                chip={chip}
                onChip={setChip}
                stale={stale}
                onTick={(view, on) => setTicks((all) => override(all, view.key, on, defaultTick(view.row)))}
                onChoice={(view, choice) => setChoices((all) => override(all, view.key, choice, defaultChoice(view.row)))}
                onWhy={setWhy}
                onNext={open}
                nextLabel={manager ? 'Next: send for approval' : 'Next: publish'}
                offline={offline}
                shopCategories={used(data.rows.map((row) => row.shopCategoryId), shopCategories)}
                silverCategories={used(data.rows.map((row) => row.silverCategoryId), data.categories)}
              />
            </>
          )}
        </>
      )}
      {job && data ? (
        <ConfirmSheet
          title={manager ? `Send ${plural(count, 'price', 'prices')} for approval?` : `Publish ${plural(count, 'price', 'prices')}?`}
          lines={publishLines({
            views: asking!.views,
            manager,
            proposed: job.proposed,
            categories: data.categories,
            onShowBig: showBig,
          })}
          action={label}
          busyLabel={progress ? `${busyVerb} ${progress} of ${job.total}…` : `${busyVerb}…`}
          reason={offline ? 'Needs a connection.' : null}
          onConfirm={(token) => confirm(job, token)}
          onClose={() => close(job)}
        />
      ) : null}
      {why ? (
        <WhySheet
          name={`${why.row.productName}, ${why.row.label}`}
          lookId={lookId}
          load={() =>
            desk.why({
              target: why.row.target,
              ...(why.row.handSet && why.choice === 'keep' ? { typedPricePaise: why.row.now.beforeGstPaise } : {}),
              ...(proposed.length ? { proposed } : {}),
            })
          }
          {...(why.row.handSet && why.choice === 'keep' ? { typedPaise: why.row.now.beforeGstPaise } : {})}
          onClose={() => setWhy(null)}
        />
      ) : null}
      <LeaveGuard
        atRisk={() => work}
        fallback={() => router.push('/admin')}
        snapshot={() => {
          const rate = proposed.length > 0 || Object.values(typed).some((text) => text.trim());
          return { count: step === 2 || !rate ? sending.length : 0, rate };
        }}
      >
        {(asked, leaving) => (
          <LeaveSheet
            {...asked}
            manager={manager}
            leaving={leaving}
            onSend={open}
            onLeave={() => {
              clear();
              writeKept(desk.space, desk.person, null);
            }}
          />
        )}
      </LeaveGuard>
    </>
  );
}
