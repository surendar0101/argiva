/**
 * What the person has ticked and typed in Change many, and the prices it is about. Kept in this tab;
 * a row that changed since it was ticked is unticked and named, so an amount is never applied twice.
 */
import type { GstSetting, RoundingRule } from '@argiva/pricing';
import { useCallback, useEffect, useRef, useState } from 'react';
import { pickedKey } from '../../../lib/clear-price-work';
import { keyOf } from '../../../components/admin/prices/types';
import type { PieceRateRow } from '../../../server/admin/price-review';
import type { PriceDesk } from '../desk';
import { readKept, writeKept } from '../kept';
import type { Unit } from './rows';

export interface Data {
  /** Null while they are read again, and after that failed. */
  rows: PieceRateRow[] | null;
  rounding: RoundingRule;
  gst: GstSetting;
}

/** What the arrival from Products ticked. */
export interface From {
  products: number;
  prices: number;
  workedOut: number;
  unpriced: number;
}

interface Kept {
  ticks: Record<string, boolean>;
  typed: Record<string, string>;
  amount: string;
  unit: Unit;
  down: boolean;
  seen: Record<string, number>;
  from: From | null;
}

const NO_READ = 'Could not load the prices.';

/** The products ticked on the Products list, if it handed any over. */
function readPicked(key: string): string[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const found: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? 'null');
    return Array.isArray(found) && found.length ? found.filter((id): id is string => typeof id === 'string') : null;
  } catch {
    return null;
  }
}

function forgetPicked(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Storage refused: nothing to forget.
  }
}

export function useMany(desk: PriceDesk) {
  const [start] = useState(() => readKept<Kept>('change-many', desk.space, desk.person));
  const [ticks, setTicks] = useState<Record<string, boolean>>(start?.ticks ?? {});
  const [typed, setTyped] = useState<Record<string, string>>(start?.typed ?? {});
  const [amount, setAmount] = useState(start?.amount ?? '');
  const [unit, setUnit] = useState<Unit>(start?.unit ?? 'rupees');
  const [down, setDown] = useState(start?.down ?? false);
  const [from, setFrom] = useState<From | null>(start?.from ?? null);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const reads = useRef(0);
  const picked = useRef<string[] | null>(null);
  // Practice has made-up products, so it has its own key: neither reads the other's choice.
  const [handed] = useState(() => readPicked(pickedKey(desk.space, desk.person)));
  /** The price version of each ticked row last on the screen. */
  const seen = useRef<Record<string, number>>(start?.seen ?? {});

  /** Reads the prices. None are on the screen meanwhile, nor after a failure. */
  const load = useCallback(async (): Promise<void> => {
    const read = ++reads.current;
    setData((now) => now && { ...now, rows: null });
    setFailed(null);
    const fail = (message: string) => {
      setData((now) => now && { ...now, rows: null });
      setFailed(message);
    };
    let answer: Awaited<ReturnType<PriceDesk['pieceRate']>>;
    try {
      answer = await desk.pieceRate();
    } catch {
      if (read === reads.current) fail(NO_READ);
      return;
    }
    if (read !== reads.current) return;
    if (!answer.ok) return fail(answer.message);
    const { rows, rounding, gst, workedOut } = answer;
    const changed = rows.filter((row) => (seen.current[keyOf(row.target)] ?? row.expectedVersion) !== row.expectedVersion);
    const gone = new Set(changed.map((row) => keyOf(row.target)));
    seen.current = Object.fromEntries(Object.entries(seen.current).filter(([key]) => !gone.has(key)));
    const listed = new Set(rows.map((row) => keyOf(row.target)));
    const chosen = picked.current;
    picked.current = null;
    if (chosen) {
      const wanted = new Set(chosen);
      const theirs = rows.filter((row) => wanted.has(row.productId));
      const products = new Set(theirs.map((row) => row.productId));
      const weighed = workedOut.filter((id) => wanted.has(id)).length;
      // A new choice starts clean: an amount or a price left over must not reach these rows unasked.
      setAmount('');
      setTyped({});
      setTicks(Object.fromEntries(theirs.map((row) => [keyOf(row.target), true])));
      setFrom({ products: products.size, prices: theirs.length, workedOut: weighed, unpriced: wanted.size - products.size - weighed });
      forgetPicked(pickedKey(desk.space, desk.person));
    } else {
      // Ticks of prices that are no longer listed are nothing to keep.
      setTicks((all) => Object.fromEntries(Object.entries(all).filter(([key]) => listed.has(key) && !gone.has(key))));
    }
    // Rows just chosen on Products have no earlier tick to lose.
    if (changed.length && !chosen) {
      const names = changed.map((row) => `${row.productName}, ${row.label}`).join('; ');
      setNotice((now) => [now, `Changed meanwhile and now unticked: ${names}.`].filter(Boolean).join(' '));
    }
    setData({ rows, rounding, gst });
  }, [desk]);

  useEffect(() => {
    picked.current = handed;
    void Promise.resolve().then(load);
  }, [handed, load]);

  const rows = data?.rows;
  useEffect(() => {
    // With no prices on the screen, those last seen still stand.
    if (rows) {
      seen.current = Object.fromEntries(rows.filter((row) => ticks[keyOf(row.target)]).map((row) => [keyOf(row.target), row.expectedVersion]));
    }
    const any = amount || from || Object.values(ticks).some(Boolean) || Object.values(typed).some((text) => text.trim());
    writeKept<Kept>('change-many', desk.space, desk.person, any ? { ticks, typed, amount, unit, down, from, seen: seen.current } : null);
  });

  return {
    ticks,
    setTicks,
    typed,
    setTyped,
    amount,
    setAmount,
    unit,
    setUnit,
    down,
    setDown,
    from,
    setFrom,
    data,
    setData,
    failed,
    notice,
    setNotice,
    load,
  };
}

export type Many = ReturnType<typeof useMany>;
