/** What the person has typed, ticked and sent in a rate change, restored from this tab. */
import { useRef, useState } from 'react';
import { newToken } from '../../../lib/new-token';
import type { PriceDesk, SilverRate } from '../desk';
import { readKept } from '../kept';
import type { Kept } from './kept';
import { joins, ratesIn, ratesKey, sharesCategory, stillOpen, stillSent } from './sent';
import type { ProposedRate } from '../../../server/admin/rate-change';

const same = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([key, value]) => b[key] === value);

export function useWork(desk: PriceDesk) {
  const [start] = useState(() => readKept<Kept>('rate-change', desk.space, desk.person));
  const [step, setStep] = useState<1 | 2>(start?.step ?? 1);
  const [typed, setTyped] = useState(start?.typed ?? {});
  const [proposed, setProposed] = useState(start?.proposed ?? []);
  /** `settled` is what was left unticked by the last send: kept, but no longer something unsent. */
  const [{ ticks, settled }, setPicked] = useState(() => ({ ticks: start?.ticks ?? {}, settled: start?.settled ?? {} }));
  const [choices, setChoices] = useState(start?.choices ?? {});
  const [sent, setSent] = useState(start?.sent ?? []);
  const basis = useRef(start?.basis ?? null);
  /** The batches that sent something and may still be joined, each with every rate it asked for. */
  const batches = useRef(start?.batches ?? []);
  /** Draws again, so that a change to a ref alone is kept too. */
  const [, redraw] = useState(0);
  /** Batches not known to have sent anything, so that a retry carries the same one. */
  const drafts = useRef(new Map<string, string>());
  /** The price version of each ticked row last on the screen, kept while the prices are read again. */
  const seen = useRef<Record<string, number>>(start?.seen ?? {});

  /**
   * The batch for these rates, for every chunk, retry and later send: a second would replace the
   * first's rate. A batch that asked for more or fewer silver types is joined too.
   */
  const batchFor = (proposed: ProposedRate[]) => {
    const known = [...batches.current].reverse().find((one) => joins(one.rates, proposed));
    if (known) return known.id;
    const rates = ratesKey(proposed);
    const id = drafts.current.get(rates) ?? newToken();
    drafts.current.set(rates, id);
    return id;
  };
  /** The batch sent something: it replaces those whose rates it asked for anew. */
  const remember = (proposed: ProposedRate[], id: string) => {
    const known = batches.current.find((one) => one.id === id);
    const kept = ratesIn(known?.rates ?? '[]').filter((old) => !sharesCategory([old], proposed));
    batches.current = [
      ...batches.current.filter((one) => one.id !== id && !sharesCategory(ratesIn(one.rates), proposed)),
      { rates: ratesKey([...kept, ...proposed]), id },
    ];
    drafts.current = new Map();
  };
  /** No answer came, so it may have sent something: never at the cost of what is known to have. */
  const mayHaveSent = (proposed: ProposedRate[], id: string) => {
    if (!batches.current.some((one) => one.id === id)) batches.current = [...batches.current, { rates: ratesKey(proposed), id }];
    redraw((times) => times + 1);
  };
  /** A batch that can take no more: not used again, sent or not. */
  const dropDrafts = (ids: string[]) => {
    drafts.current = new Map([...drafts.current].filter(([, id]) => !ids.includes(id)));
  };
  /** Forgets it, and gives the rates it had asked for, when it is known to have sent something. */
  const forgetBatch = (id: string) => {
    const known = batches.current.find((one) => one.id === id);
    batches.current = batches.current.filter((one) => one.id !== id);
    dropDrafts([id]);
    return known ? ratesIn(known.rates) : null;
  };
  /** The rates as just read: what the Owner has decided since is no longer joined or called stranded. */
  const prune = (categories: SilverRate[]) => {
    dropDrafts(batches.current.filter((one) => !stillOpen(one.rates, categories)).map((one) => one.id));
    batches.current = batches.current.filter((one) => stillOpen(one.rates, categories));
    const still = stillSent(sent, categories);
    const held = new Set(still.flatMap((one) => one.keys));
    const gone = sent.flatMap((one) => one.keys).filter((key) => !held.has(key));
    setSent((now) => stillSent(now, categories));
    // What was chosen for them was sent: it is not something unsent now.
    if (gone.length) setChoices((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !gone.includes(key))));
  };
  /** Takes the versions now on the screen, when there are any, and gives the last ones taken. */
  const see = (now: Record<string, number> | null) => (seen.current = now ?? seen.current);
  /** Rows that have gone have no version to compare any more. */
  const unsee = (keys: Set<string>) => {
    seen.current = Object.fromEntries(Object.entries(seen.current).filter(([key]) => !keys.has(key)));
  };
  const setBasis = (rates: string | null) => {
    basis.current = rates;
  };
  /** The refs as they are now, for keeping and comparing. */
  const marks = () => ({ basis: basis.current, batches: batches.current });

  const setTicks = (next: (all: Record<string, boolean>) => Record<string, boolean>) =>
    setPicked((now) => ({ ...now, ticks: next(now.ticks) }));

  /** After a send: only the unticks stay, and what was chosen for the prices sent with a rate. */
  const settle = (recorded: string[]) => {
    setPicked((now) => {
      const unticked = Object.fromEntries(Object.entries(now.ticks).filter(([, on]) => !on));
      return { ticks: unticked, settled: unticked };
    });
    setChoices((all) => Object.fromEntries(Object.entries(all).filter(([key]) => recorded.includes(key))));
  };

  const sentKeys = sent.flatMap((one) => one.keys);
  /** The choices of rows not recorded as sent, or of those that are. */
  const choicesOf = (all: typeof choices, ofSent: boolean) =>
    Object.fromEntries(Object.entries(all).filter(([key]) => sentKeys.includes(key) === ofSent));

  /** Something not yet sent would be lost. */
  const unsent =
    !same(ticks, settled) ||
    Object.keys(choicesOf(choices, false)).length > 0 ||
    proposed.length > 0 ||
    Object.values(typed).some((text) => text.trim());

  /** Forgets what was not sent. What was sent stays known. */
  const clear = () => {
    setPicked({ ticks: {}, settled: {} });
    setChoices((all) => choicesOf(all, true));
    setTyped({});
    setProposed([]);
  };

  return {
    start,
    step,
    setStep,
    typed,
    setTyped,
    proposed,
    setProposed,
    ticks,
    setTicks,
    choices,
    setChoices,
    settled,
    settle,
    sent,
    setSent,
    batchFor,
    remember,
    mayHaveSent,
    forgetBatch,
    prune,
    sentKeys,
    see,
    unsee,
    choicesOf,
    setBasis,
    marks,
    unsent,
    clear,
  };
}

export type Work = ReturnType<typeof useWork>;
