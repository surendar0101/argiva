/** What the person has typed, ticked and sent in a rate change, restored from this tab. */
import { useRef, useState } from 'react';
import { newToken } from '../../../lib/new-token';
import type { PriceDesk } from '../desk';
import { readKept } from './kept';

const same = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([key, value]) => b[key] === value);

export function useWork(desk: PriceDesk) {
  const [start] = useState(() => readKept(desk.space, desk.person));
  const [step, setStep] = useState<1 | 2>(start?.step ?? 1);
  const [typed, setTyped] = useState(start?.typed ?? {});
  const [proposed, setProposed] = useState(start?.proposed ?? []);
  /** `settled` is what was left unticked by the last send: kept, but no longer something unsent. */
  const [{ ticks, settled }, setPicked] = useState(() => ({ ticks: start?.ticks ?? {}, settled: start?.settled ?? {} }));
  const [choices, setChoices] = useState(start?.choices ?? {});
  const [sent, setSent] = useState(start?.sent ?? null);
  const basis = useRef(start?.basis ?? null);
  const batch = useRef(start?.batch ?? null);

  /** The one batch for these rates, the same for every chunk and retry: a second would replace the first's rate. */
  const batchFor = (rates: string) => {
    if (batch.current?.rates !== rates) batch.current = { rates, id: newToken() };
    return batch.current.id;
  };
  const forgetBatch = () => {
    batch.current = null;
  };
  const setBasis = (rates: string | null) => {
    basis.current = rates;
  };
  /** The refs as they are now, for keeping and comparing. */
  const marks = () => ({ basis: basis.current, batch: batch.current });

  const setTicks = (next: (all: Record<string, boolean>) => Record<string, boolean>) =>
    setPicked((now) => ({ ...now, ticks: next(now.ticks) }));

  /** After a send: only the unticks stay. */
  const settle = () => {
    setPicked((now) => {
      const unticked = Object.fromEntries(Object.entries(now.ticks).filter(([, on]) => !on));
      return { ticks: unticked, settled: unticked };
    });
    setChoices({});
  };

  /** Something not yet sent would be lost. */
  const unsent =
    !same(ticks, settled) ||
    Object.keys(choices).length > 0 ||
    proposed.length > 0 ||
    Object.values(typed).some((text) => text.trim());

  /** Forgets what was not sent. What was sent stays known. */
  const clear = () => {
    setPicked({ ticks: {}, settled: {} });
    setChoices({});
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
    forgetBatch,
    setBasis,
    marks,
    unsent,
    clear,
  };
}

export type Work = ReturnType<typeof useWork>;
