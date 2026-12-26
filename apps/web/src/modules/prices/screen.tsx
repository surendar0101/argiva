'use client';

/**
 * The Prices screen: the switch between its three parts and the part that is open. It asks only the
 * desk, so Practice can show the same screen.
 */
import type { ThemeId } from '@argiva/design-tokens';
import { changeMode } from '@argiva/domain';
import Link from 'next/link';
import { useRef, type ComponentProps } from 'react';
import { LinkPending } from '../../components/admin/frame/waiting';
import { BulkTable } from '../../components/admin/prices/bulk-table';
import type { CategoryChoice, PublishAction } from '../../components/admin/prices/types';
import { Unavailable } from '../../components/admin/pricing/unavailable';
import { newToken } from '../../lib/new-token';
import { OUT_OF_STEP, publishedAnswer } from '../../lib/pricing-answer';
import type { PriceDesk } from './desk';
import styles from './prices.module.css';
import { RateChange } from './rate/rate-change';

export type PricesPart = 'rate' | 'many' | 'offers';

type Listed<Table extends (props: never) => unknown> = Omit<Parameters<Table>[0], 'action' | 'mode'>;

/** What the open part is drawn from; `problem` says why it could not be read. */
export type PricesContent =
  | { part: 'rate'; shopCategories: CategoryChoice[]; lookId: ThemeId }
  | { part: 'many'; list: Listed<typeof BulkTable> }
  | { part: 'rate' | 'many'; problem: string }
  | { part: 'offers' };

const PARTS: [PricesPart, string][] = [
  ['rate', 'Rate change'],
  ['many', 'Change many'],
  ['offers', 'Offers'],
];

const ADDRESSES: Record<PricesPart, string> = {
  rate: '/admin/prices',
  many: '/admin/prices?tab=many',
  offers: '/admin/prices?tab=offers',
};

/**
 * Publishing for the price tables. The token is made here and sent again while the same rows are
 * tried again, so that a lost answer publishes nothing twice.
 */
function useListPublish(desk: PriceDesk): PublishAction {
  const unsent = useRef<{ rows: string; token: string } | null>(null);
  return async (rows) => {
    const key = JSON.stringify(rows);
    if (unsent.current?.rows !== key) unsent.current = { rows: key, token: newToken() };
    const result = await desk.publish({ token: unsent.current.token, rows });
    if (!result.ok) return { status: 'error', message: result.message, ...(OUT_OF_STEP.has(result.reason) ? { reload: true } : {}) };
    unsent.current = null;
    return publishedAnswer(result);
  };
}

export function PricesScreen({
  desk,
  content,
  hrefOf = (part) => ADDRESSES[part],
}: {
  desk: PriceDesk;
  content: PricesContent;
  hrefOf?: ((part: PricesPart) => ComponentProps<typeof Link>['href']) | undefined;
}) {
  const publish = useListPublish(desk);
  const mode = changeMode(desk.role) === 'apply' ? 'apply' : 'request';

  let body;
  if (content.part === 'offers') body = <p>Offers are coming in this update.</p>;
  else if ('problem' in content) body = <Unavailable message={content.problem} />;
  else if (content.part === 'many') {
    body = (
      <>
        <p>Raise or lower many prices you typed, or type a new price into a row.</p>
        <BulkTable {...content.list} action={publish} mode={mode} />
      </>
    );
  } else body = <RateChange desk={desk} lookId={content.lookId} shopCategories={content.shopCategories} />;

  return (
    <>
      <nav aria-label="Price screens">
        <ul className={styles.parts}>
          {PARTS.map(([part, label]) => (
            <li key={part}>
              <Link href={hrefOf(part)} className={styles.part} aria-current={part === content.part ? 'page' : undefined}>
                {label}
                <LinkPending />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {body}
    </>
  );
}
