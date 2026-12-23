'use client';

import type { AdminRole } from '@argiva/domain';
import styles from './frame.module.css';
import { menuFor } from './modules';
import { MoreSheet } from './more-sheet';
import { AddProduct, MenuLink } from './rail';

/** The phone's menu: up to three screens, "Add" in the middle and More. */
export function BottomBar({ role }: { role: AdminRole }) {
  const { bottom, more, canAdd } = menuFor(role);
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
    <nav className={styles.bar} aria-label="Admin menu" data-frame="bar">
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
