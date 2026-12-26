'use client';

/**
 * A rate change in three steps: 1 the rate, 2 the check, 3 publish (a Manager's: send for approval).
 * It asks only the desk, so Practice can show the same steps. The Owner's rate is saved on leaving
 * step 1; a Manager's is only proposed, and goes with the prices as one batch.
 */
import type { ThemeId } from '@argiva/design-tokens';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { plural } from '../../../components/admin/prices/price-cells';
import { keyOf, type CategoryChoice } from '../../../components/admin/prices/types';
import { ConfirmSheet } from '../../../components/admin/price-sheets/confirm-sheet';
import { LeaveGuard } from '../../../components/admin/price-sheets/leave-guard';
import { WhySheet } from '../../../components/admin/price-sheets/why-sheet';
import { newToken } from '../../../lib/new-token';
import type { RateClash } from '../../../server/admin/rate-change';
import type { PriceDesk } from '../desk';
import { useOffline } from '../../../components/admin/use-offline';
import { CheckStep } from './check-step';
import { writeKept } from '../kept';
import { LeaveSheet } from '../leave-sheet';
import { Outcome } from '../outcome';
import { saidIn } from '../send';
import { publishLines } from './publish-lines';
import { RateStep, readRate } from './rate-step';
import { defaultChoice, defaultTick, toPublish, viewOf, type Chip, type RowView } from './rows';
import { ratesKey, replacedBy, strandedLine } from './sent';
import { StepBar } from './step-bar';
import { RATE_SAVED, usePublish, type Result } from './use-publish';
import { useReview } from './use-review';
import { useWork } from './use-work';
import styles from './rate.module.css';

/** Sets a row's choice, or forgets it when it is what the row starts with. */
function override<T>(all: Record<string, T>, key: string, value: T, start: T): Record<string, T> {
  const next = { ...all, [key]: value };
  if (value === start) delete next[key];
  return next;
}

export function RateChange({
  desk,
  lookId,
  shopCategories,
  fallback,
}: {
  desk: PriceDesk;
  lookId: ThemeId;
  shopCategories: CategoryChoice[];
  fallback?: (() => void) | undefined;
}) {
  const router = useRouter();
  const manager = desk.role === 'manager';
  const offline = useOffline();
  const work = useWork(desk);
  const { start, step, setStep, typed, setTyped, proposed, setProposed, ticks, setTicks, choices, setChoices, sent, unsent } = work;
  const [clashes, setClashes] = useState<RateClash[]>([]);
  const [chip, setChip] = useState<Chip>('all');
  const [auto, setAuto] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [saving, setSaving] = useState(false);
  const [why, setWhy] = useState<RowView | null>(null);
  const rateToken = useRef<{ rates: string; token: string } | null>(null);
  /** What was ticked when the work was kept, checked against the first read. Kept only to remember what was sent, there is none. */
  const unfinished =
    start && (start.step === 2 || start.proposed.length || [start.ticks, start.choices, start.typed].some((one) => Object.keys(one).length));
  const seen = useRef(unfinished ? start.seen : null);

  const review = useReview(desk, {
    read: work.prune,
    withdrawn: (found, wasApproved) => {
      setProposed([]);
      if (wasApproved) {
        setChoices((all) => work.choicesOf(all, false));
        work.setSent([]);
        setNotice(RATE_SAVED);
      } else {
        setClashes(found);
        setStep(1);
      }
    },
    opened: (rows, rates, clashed) => {
      const out = rows.filter(defaultTick).length;
      // At proposed rates the difference is the change itself, not prices left behind.
      if (!rates.length) setAuto(out);
      const kept = seen.current;
      seen.current = null;
      if (!kept) return clashed ? undefined : setStep(out ? 2 : 1);
      const changed = rows.filter((row) => (kept[keyOf(row.target)] ?? row.expectedVersion) !== row.expectedVersion);
      const present = new Set(rows.map((row) => keyOf(row.target)));
      // Ticks of prices that are no longer listed are nothing to keep.
      setTicks((all) => ({
        ...Object.fromEntries(Object.entries(all).filter(([key]) => present.has(key))),
        ...Object.fromEntries(changed.map((row) => [keyOf(row.target), false])),
      }));
      if (changed.length) {
        setNotice(`Changed meanwhile and now unticked: ${changed.map((row) => `${row.productName}, ${row.label}`).join('; ')}.`);
      }
    },
  });
  const { data, failed, load } = review;

  useEffect(() => {
    void Promise.resolve().then(() => load(start?.proposed ?? [], true));
  }, [load, start]);

  const rows = data?.rows ?? null;
  const views = (rows ?? []).map((row) => viewOf(row, ticks, choices));
  const sending = toPublish(views);
  const publish = usePublish({
    desk,
    work,
    review,
    says: { notice: setNotice, result: setResult, clashes: setClashes, chip: setChip, auto: setAuto },
  });

  useEffect(() => {
    // With no prices on the screen, those last seen still stand.
    const seenNow = work.see(rows ? Object.fromEntries(sending.map(({ key, row }) => [key, row.expectedVersion])) : null);
    const kept = unsent || sent.length || work.marks().batches.length || Object.keys(ticks).length || Object.keys(choices).length;
    writeKept(
      'rate-change',
      desk.space,
      desk.person,
      kept
        ? {
            step,
            typed,
            proposed,
            ticks,
            choices,
            settled: work.settled,
            ...work.marks(),
            sent,
            seen: seenNow,
          }
        : null,
    );
  });

  /** Focus follows the step, so that it is read out. */
  const heading = useRef<HTMLHeadingElement>(null);
  const shownStep = data ? step : null;
  const lastStep = useRef<number | null>(null);
  useEffect(() => {
    if (shownStep === null) return;
    if (lastStep.current !== null && lastStep.current !== shownStep) heading.current?.focus();
    lastStep.current = shownStep;
  }, [shownStep]);

  /** The rates typed that differ from those saved. */
  const typedRates = (data?.categories ?? []).flatMap((category) => {
    const paise = readRate(typed[category.id] ?? '');
    return typeof paise === 'number' && paise !== category.ratePaisePerGram
      ? [{ silverCategoryId: category.id, expectedVersion: category.version, ratePaisePerGram: paise }]
      : [];
  });

  async function next() {
    const rates = typedRates;
    if (!data || saving || !rates.length) return;
    setSaving(true);
    setNotice(null);
    setResult(null);
    // Ticks made for other rates no longer hold; unticks do.
    const sameRates = work.marks().basis === ratesKey(rates);
    const rebase = () => {
      work.setBasis(ratesKey(rates));
      if (!sameRates) {
        const again = replacedBy(sent, rates).flatMap((one) => one.keys);
        setTicks((all) => ({
          ...Object.fromEntries(Object.entries(all).filter(([, on]) => !on)),
          ...Object.fromEntries(again.map((key) => [key, true])),
        }));
        // What was chosen for a sent row stays: it may be ticked again.
        setChoices((all) => work.choicesOf(all, true));
      }
      setChip('all');
      setAuto(0);
    };
    try {
      if (manager) {
        const found = await desk.review({ proposed: rates });
        if (!found.ok) {
          review.drop();
          return 'clashes' in found ? setClashes(found.clashes) : setNotice(found.message);
        }
        rebase();
        review.show(found.rows, found.gst.enabled);
        setProposed(rates);
      } else {
        const key = JSON.stringify(rates);
        if (rateToken.current?.rates !== key) rateToken.current = { rates: key, token: newToken() };
        const saved = await desk.saveRates({ token: rateToken.current.token, rates });
        if (!saved.ok) return 'clashes' in saved ? setClashes(saved.clashes) : setNotice(saved.message);
        rateToken.current = null;
        setNotice('Rate saved. No price has changed yet.');
        setTyped({});
        rebase();
        // The prices on the screen are at the old rate.
        review.setData(null);
        await load([]);
      }
      setStep(2);
    } catch {
      review.drop();
      // An Owner's rate may have been saved; a Manager's was only being read.
      setNotice(manager ? 'Could not load the review.' : 'No answer came, so it may or may not have gone through. Try again; nothing is saved twice.');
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

  /** A Manager typing again withdraws the rates proposed: the list must not show ones no longer in the box. */
  function type(id: string, text: string) {
    setTyped((all) => ({ ...all, [id]: text }));
    if (!proposed.length) return;
    setProposed([]);
    review.drop();
    void load([]);
  }

  function toStep(to: 1 | 2) {
    setStep(to);
    setChip('all');
    if (to === 2 && !rows) void load(proposed);
  }

  const used = (ids: (string | null)[], all: { id: string; name: string }[]) =>
    all.filter((item) => ids.includes(item.id)).map(({ id, name }) => ({ id, name }));
  const stale = new Set((result?.skipped ?? []).map((skipped) => keyOf(skipped.target)));
  const { asking, progress } = publish;
  const job = asking?.job ?? null;
  const count = job?.total ?? sending.length;
  // After a part has gone through, the button names only what is still to go.
  const left = job ? job.total - job.sent : count;
  const label = manager ? `Send ${left} for approval` : `Publish ${plural(left, 'price', 'prices')}`;
  const busyVerb = manager ? 'Sending' : 'Publishing';
  const stranded = strandedLine(sent, proposed.length ? proposed : typedRates);

  return (
    <>
      {notice ? (
        <p role="status" className={styles.note}>
          {saidIn(desk.space, notice)}
        </p>
      ) : null}
      {result ? (
        <Outcome
          {...result}
          text={saidIn(desk.space, result.text)}
          onShow={() => {
            setStep(2);
            setChip('stale');
          }}
        />
      ) : null}
      {failed ? (
        <div role="alert" className={styles.note}>
          <p>{failed}</p>
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              review.setFailed(null);
              void load(proposed, !data);
            }}
          >
            Try again
          </button>
        </div>
      ) : null}
      {!data ? (
        failed ? null : <p role="status">Loading…</p>
      ) : (
        <>
          <StepBar current={job ? 3 : step} last={manager ? 'Send' : 'Publish'} onStep={toStep} />
          <h2 ref={heading} tabIndex={-1}>
            {step === 1 ? 'New rate' : 'Check the prices'}
          </h2>
          {step === 1 && stranded ? <p className={styles.note}>{stranded}</p> : null}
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
          ) : !rows ? (
            failed ? null : <p role="status">Loading…</p>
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
                onNext={() => publish.open(views)}
                nextLabel={manager ? 'Next: send for approval' : 'Next: publish'}
                offline={offline}
                shopCategories={used(rows.map((row) => row.shopCategoryId), shopCategories)}
                silverCategories={used(rows.map((row) => row.silverCategoryId), data.categories)}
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
            stranded: asking!.stranded,
            onShowBig: publish.showBig,
          })}
          action={label}
          busyLabel={progress ? `${busyVerb} ${progress} of ${job.total}…` : `${busyVerb}…`}
          reason={offline ? 'Needs a connection.' : null}
          onConfirm={(token) => publish.confirm(job, token)}
          onClose={publish.close}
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
        atRisk={() => unsent}
        fallback={fallback ?? (() => router.push('/admin'))}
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
            onSend={() => publish.open(views)}
            onLeave={work.clear}
          />
        )}
      </LeaveGuard>
    </>
  );
}
