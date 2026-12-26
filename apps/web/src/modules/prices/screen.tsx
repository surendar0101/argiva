'use client';

/**
 * The Prices screen: the switch between its three parts and the part that is open. It asks only the
 * desk, so Practice can show the same screen.
 */
import type { ThemeId } from '@argiva/design-tokens';
import Link from 'next/link';
import type { ComponentType, ReactNode } from 'react';
import { LinkPending } from '../../components/admin/frame/waiting';
import type { CategoryChoice } from '../../components/admin/prices/types';
import { Unavailable } from '../../components/admin/pricing/unavailable';
import type { PriceDesk } from './desk';
import { ChangeMany } from './many/change-many';
import styles from './prices.module.css';
import { Offers } from './offers/offers';
import { RateChange } from './rate/rate-change';

export type PricesPart = 'rate' | 'many' | 'offers';

/** `Link`, or what stands in for it: Practice gives its own, so that no address leads out of it. */
export type PriceLink = ComponentType<{ href: string; className?: string | undefined; 'aria-current'?: 'page' | undefined; children?: ReactNode }>;

/** What the open part is drawn from; `problem` says why it could not be read. */
export type PricesContent =
  | { part: 'rate' | 'many'; shopCategories: CategoryChoice[]; lookId: ThemeId }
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

export function PricesScreen({
  desk,
  content,
  link: Anchor = Link,
  fallback,
}: {
  desk: PriceDesk;
  content: PricesContent;
  link?: PriceLink | undefined;
  /** Where Back goes from a tab with nothing behind it, in place of the admin's Today: Practice gives its own. */
  fallback?: (() => void) | undefined;
}) {
  let body;
  if (content.part === 'offers') body = <Offers desk={desk} link={Anchor} />;
  else if ('problem' in content) body = <Unavailable message={content.problem} />;
  else if (content.part === 'many') body = <ChangeMany desk={desk} fallback={fallback} lookId={content.lookId} shopCategories={content.shopCategories} />;
  else body = <RateChange desk={desk} fallback={fallback} lookId={content.lookId} shopCategories={content.shopCategories} />;

  return (
    <>
      <nav aria-label="Price screens">
        <ul className={styles.parts}>
          {PARTS.map(([part, label]) => (
            <li key={part}>
              <Anchor href={ADDRESSES[part]} className={styles.part} aria-current={part === content.part ? 'page' : undefined}>
                {label}
                <LinkPending />
              </Anchor>
            </li>
          ))}
        </ul>
      </nav>
      {body}
    </>
  );
}
