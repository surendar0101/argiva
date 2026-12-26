'use client';

import type { AdminRole } from '@argiva/domain';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useId, type ReactNode } from 'react';
import styles from './frame.module.css';
import { Icon } from './icons';
import { currentModule, menuFor, type AdminModule } from './modules';
import { LinkPending } from './waiting';

const GROUP_LABELS: Record<AdminModule['group'], string> = {
  main: 'Work',
  setup: 'Shop set-up',
  records: 'People and records',
  foot: 'Always',
};

/** Where the person is. In Practice no page is fetched in advance: it sends nothing once loaded. */
export function useFrameLocation() {
  const current = currentModule(usePathname());
  return { current, prefetch: current === 'practice' ? false : null };
}

/** What the menu shows beside a screen's link, such as a count. It stands outside the link, so the link's name stays. */
export type MenuBadges = Partial<Record<string, ReactNode>>;

export function MenuLink({ module, className }: { module: AdminModule; className: string | undefined }) {
  const { current, prefetch } = useFrameLocation();
  const here = module.id === current;
  return (
    <Link href={module.href} prefetch={prefetch} className={className} aria-current={here ? 'page' : undefined}>
      <Icon name={module.icon} filled={here} />
      <span>{module.label}</span>
      <LinkPending />
    </Link>
  );
}

/** One named group of the menu, as in the side menu and the More sheet. */
export function MenuGroup({
  group,
  items,
  badges,
  children,
}: {
  group: AdminModule['group'];
  items: AdminModule[];
  badges?: MenuBadges | undefined;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <>
      <p id={id} className={styles.groupLabel} data-group={group}>
        {GROUP_LABELS[group]}
      </p>
      <ul className={styles.list} aria-labelledby={id}>
        {items.map((module) => (
          <li key={module.id} className={badges?.[module.id] ? styles.badged : undefined}>
            <MenuLink module={module} className={styles.item} />
            {badges?.[module.id]}
          </li>
        ))}
        {children}
      </ul>
    </>
  );
}

export function AddProduct({ label, className }: { label: string; className: string | undefined }) {
  const { prefetch } = useFrameLocation();
  return (
    <Link href="/admin/products/new" prefetch={prefetch} className={className}>
      <Icon name="plus" />
      <span>{label}</span>
      <LinkPending />
    </Link>
  );
}

/** The computer's menu, down the side. `you` sits at its foot. */
export function Rail({ role, you, badges }: { role: AdminRole; you: ReactNode; badges?: MenuBadges | undefined }) {
  const { bottom, more } = menuFor(role);
  const itemsOf = (group: AdminModule['group']) => more.find((entry) => entry.group === group)?.items ?? [];
  return (
    <nav className={styles.rail} aria-label="Admin menu" data-frame="rail">
      <p className={styles.logo}>ARGIVA</p>
      <MenuGroup group="main" items={[...bottom, ...itemsOf('main')]} badges={badges} />
      {(['setup', 'records'] as const).map((group) =>
        itemsOf(group).length > 0 ? <MenuGroup key={group} group={group} items={itemsOf(group)} /> : null,
      )}
      <div className={styles.foot}>
        <MenuGroup group="foot" items={itemsOf('foot')}>
          <li>{you}</li>
        </MenuGroup>
      </div>
    </nav>
  );
}
