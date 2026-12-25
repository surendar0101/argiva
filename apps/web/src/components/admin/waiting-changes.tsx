'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { deviceDatabase, KEPT_REMOVED_EVENT, listKept, noteSignedIn, type KeptRow } from '../../lib/kept-database';
import styles from './admin.module.css';
import { LinkPending } from './frame/waiting';

const READ_AGAIN_MS = 5000;

/**
 * On every signed-in screen. It notes who is signed in on this device, so that pages open in other
 * tabs can tell, and removes changes another person left on it. And it says when this person's
 * changes are still waiting for a product that is not open: only that product's page sends them.
 */
export function WaitingChanges({ person }: { person: string }) {
  const pathname = usePathname();
  const [rows, setRows] = useState<KeptRow[]>([]);

  useEffect(() => noteSignedIn(person), [person]);
  useEffect(() => {
    let current = true;
    const read = () =>
      void listKept(deviceDatabase(), person).then((found) => {
        if (current) setRows(found);
      });
    read();
    // A page just left may still be saving. Another tab tells nobody, so it is asked once more.
    const again = window.setTimeout(read, READ_AGAIN_MS);
    window.addEventListener(KEPT_REMOVED_EVENT, read);
    return () => {
      current = false;
      window.clearTimeout(again);
      window.removeEventListener(KEPT_REMOVED_EVENT, read);
    };
  }, [person, pathname]);

  const open = (id: string) => pathname === `/admin/products/${id}` || pathname.startsWith(`/admin/products/${id}/`);
  // Practice changes wait in the playground, which has its own screens.
  const waiting = rows.filter((row) => row.space === 'real' && !open(row.productId));
  const first = waiting[0];
  if (!first) return null;
  const count = waiting.filter((row) => row.productId === first.productId).length;
  return (
    <p className={styles.hint}>
      {count} {count === 1 ? 'change is' : 'changes are'} waiting.{' '}
      <Link href={`/admin/products/${first.productId}`} prefetch={false}>
        Open {first.productName ?? 'the product'}<LinkPending />
      </Link>
    </p>
  );
}
