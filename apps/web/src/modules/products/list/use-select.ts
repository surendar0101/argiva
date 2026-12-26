/** Select mode: whether it is on, what is ticked, and "all that match". */
import { useEffect, useRef, useState } from 'react';
import { ticksKey } from '../../../lib/clear-price-work';
import type { ListQuery } from '../../../server/admin/product-list';
import type { BulkDesk } from './bulk';
import type { Picking } from './rows';
import type { Page } from './use-rows';
import { useTicks } from './use-ticks';

type Matched = { key: string; ids: string[]; total: number };

export function useSelect(
  desk: BulkDesk | undefined,
  query: ListQuery,
  list: Pick<Page, 'rows' | 'next' | 'total'>,
  offline: boolean,
  /** The list could not be read, so nothing says why a tick is off screen. */
  unread: boolean,
) {
  const [on, setOn] = useState(false);
  const { ticks, set, toggle, keep } = useTicks(desk && ticksKey(desk.space, desk.person));
  const [pending, setPending] = useState(false);
  /** Raised after a save: what matched may no longer. */
  const [version, setVersion] = useState(0);
  const key = JSON.stringify(query);
  /** The ids that match this list, once asked for. */
  const [matched, setMatched] = useState<Matched | null>(null);
  /** The list everything was ticked for, or why that failed. */
  const [all, setAll] = useState<{ key: string; said: string } | null>(null);
  const known = matched?.key === key ? matched : null;
  const latest = useRef({ key, ticks });
  useEffect(() => {
    latest.current = { key, ticks };
  });

  const shown = new Set(list.rows.map((row) => row.id));
  const outside = [...ticks].filter((id) => !shown.has(id));
  // With more pages, a ticked row that is not on screen may still match: ask before calling it hidden.
  const ask = on && !offline && !!list.next && outside.length > 0 && !known;
  useEffect(() => {
    if (!ask || !desk) return;
    let live = true;
    desk.matching(JSON.parse(key) as ListQuery).then(
      (answer) => live && answer.ok && setMatched({ key, ids: answer.ids, total: answer.total }),
      () => {},
    );
    return () => {
      live = false;
    };
    // The desk is made anew on each draw; the list asked about is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, key, version]);

  let hidden = '';
  const are = (count: number) => `${count} ticked ${count === 1 ? 'is' : 'are'}`;
  if (outside.length) {
    const matching = new Set(known?.ids ?? []);
    const count = outside.filter((id) => !matching.has(id)).length;
    if (!list.next && !unread) hidden = count ? `${are(count)} hidden by the filters` : '';
    else if (!known) hidden = `${are(outside.length)} not in the rows shown`;
    // Past the first 200 that match, a ticked one cannot be told from a hidden one.
    else if (count) hidden = `${are(count)} ${known.total > known.ids.length ? 'not in the rows shown' : 'hidden by the filters'}`;
  }

  const everyShown = list.rows.length > 0 && list.rows.every((row) => ticks.has(row.id));
  const said = all?.key === key ? all.said : '';

  const matching = async () => {
    if (!desk || pending) return;
    setAll(null);
    setPending(true);
    const answer = await desk.matching(query).catch(() => null);
    setPending(false);
    // Another filter or another choice since it was asked for: the answer is not for them.
    if (latest.current.key !== key || latest.current.ticks !== ticks) return;
    if (!answer?.ok) return setAll({ key, said: `Could not tick them all. ${answer ? answer.message : 'Try again.'}` });
    setMatched({ key, ids: answer.ids, total: answer.total });
    set(answer.ids, true);
    setAll({ key, said: answer.total > answer.ids.length ? `The first ${answer.ids.length} are ticked.` : '' });
  };

  return {
    on,
    turn: () => setOn((before) => !before),
    ids: [...ticks],
    keep,
    pending,
    hidden,
    /** After a save: what went through is unticked, and what matched is asked for again. */
    saved: (ids: string[]) => {
      set(ids, false);
      setMatched(null);
      setAll(null);
      setVersion((before) => before + 1);
    },
    said,
    offer: everyShown && list.total > list.rows.length && !known?.ids.every((id) => ticks.has(id)),
    matching,
    all: (tick: boolean) => set(list.rows.map((row) => row.id), tick),
    picking: (rows: string[]): Picking | undefined =>
      on ? { ticks, toggle: (id, range) => toggle(id, rows, range), all: (tick) => set(rows, tick) } : undefined,
  };
}
