/** What the person has typed, ticked and sent in a rate change, restored from this tab. */
import { useRef, useState } from 'react';
import { newToken } from '../../../lib/new-token';
import type { PriceDesk, SilverRate } from '../desk';
import { readKept } from '../kept';
import type { Kept } from './kept';
import { sharesCategory, stillOpen, stillSent } from './sent';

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
  /** The batches that sent something, one for each set of rates still waiting. */
  const batches = useRef(start?.batches ?? []);
  /** Draws again, so that a change to a ref alone is kept too. */
  const [, redraw] = useState(0);
  /** Batches not known to have sent anything, so that a retry carries the same one. */
  const drafts = useRef(new Map<string, string>());
  /** The price version of each ticked row last on the screen, kept while the prices are read again. */
  const seen = useRef<Record<string, number>>(start?.seen ?? {});

  /** The one batch for these rates, for every chunk, retry and later send: a second would replace the first's rate. */
  const batchFor = (rates: string) => {
    const known = batches.current.find((one) => one.rates === rates);
    if (known) return known.id;
    const id = drafts.current.get(rates) ?? newToken();
    drafts.current.set(rates, id);
    return id;
  };
  /** The batch sent something: it replaces those whose rates it asked for anew. */
  const remember = (rates: string, id: string) => {
    const categories = (key: string) =>
      (JSON.parse(key) as [string, number][]).map(([silverCategoryId, ratePaisePerGram]) => ({ silverCategoryId, ratePaisePerGram, expectedVersion: 0 }));
    batches.current = [...batches.current.filter((one) => !sharesCategory(categories(one.rates), categories(rates))), { rates, id }];
    drafts.current = new Map();
  };
  /** No answer came, so it may have sent something: never at the cost of one known to have. */
  const mayHaveSent = (rates: string, id: string) => {
    if (!batches.current.some((one) => one.rates === rates)) batches.current = [...batches.current, { rates, id }];
    redraw((times) => times + 1);
  };
  const forgetBatch = (rates: string) => {
    batches.current = batches.current.filter((one) => one.rates !== rates);
    drafts.current.delete(rates);
  };
  /** The rates as just read: what the Owner has decided since is no longer joined or called stranded. */
  const prune = (categories: SilverRate[]) => {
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
