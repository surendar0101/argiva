'use client';

import type { AdminRole } from '@argiva/domain';
import { useEffect, useRef } from 'react';
import styles from './frame.module.css';
import { menuFor } from './modules';
import { MoreSheet } from './more-sheet';
import { AddProduct, MenuLink } from './rail';

/** The phone's menu: up to three screens, "Add" in the middle and More. */
export function BottomBar({ role }: { role: AdminRole }) {
  const { bottom, more, canAdd } = menuFor(role);
  const bar = useRef<HTMLElement>(null);
  // Large text makes it taller: what stands above it (the Ready bar) asks for its real height.
  useEffect(() => {
    const node = bar.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement.style;
    const watch = new ResizeObserver(() => root.setProperty('--admin-bottom-bar', `${node.offsetHeight}px`));
    watch.observe(node);
    return () => {
      watch.disconnect();
      root.removeProperty('--admin-bottom-bar');
    };
  }, []);
  const slots = bottom.map((module) => (
    <li key={module.id}>
      <MenuLink module={module} className={styles.slot} />
    </li>
  ));
  if (canAdd) {
    slots.splice(
      2,
      0,
      <li key="add">
        <AddProduct label="Add" className={styles.addSlot} />
      </li>,
    );
  }
  return (
    <nav ref={bar} className={styles.bar} aria-label="Admin menu" data-frame="bar">
      <ul className={styles.list}>
        {slots}
        {more.length > 0 ? (
          <li>
            <MoreSheet role={role} />
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
