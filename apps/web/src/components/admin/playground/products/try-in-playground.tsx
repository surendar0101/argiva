'use client';

/**
 * On a real product's price step: copies it into practice on this device. It uses only what the page
 * has already read, sends nothing and changes nothing real.
 */
import type { AdminRole } from '@argiva/domain';
import { Button } from '@argiva/ui';
import Link from 'next/link';
import { useState } from 'react';
import type { ProductView } from '../../../../server/admin/product-reads';
import styles from '../../admin.module.css';
import { LinkPending } from '../../frame/waiting';
import type { ProductChoices } from '../../products/choices';
import { useHydrated } from '../../use-hydrated';
import { deviceStorage } from '../practice-store';
import { useCleared } from '../use-cleared';
import { copyRealProduct } from './copy-real';
import { loadProducts, saveProducts } from './store';

export function TryInPlayground({ role, product, choices }: { role: AdminRole; product: ProductView; choices: ProductChoices }) {
  const hydrated = useHydrated();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const { cleared, check } = useCleared();

  function copy() {
    // Signed out elsewhere since this page opened: the real values must not be kept again.
    if (check()) return;
    const storage = deviceStorage();
    const loaded = loadProducts(storage);
    const outcome = copyRealProduct(loaded.state, role, product, choices);
    if (!outcome.ok) return setResult({ ok: false, message: outcome.message });
    const problem = saveProducts(storage, outcome.state);
    if (problem) return setResult({ ok: false, message: problem });
    const copied = outcome.state.products.find((one) => one.id === outcome.id)!;
    setResult({
      ok: true,
      message: `Copied “${copied.name}” (${copied.code}) into practice, with its sizes, pieces, stock, silver category, size list and tags. Its real saved prices and charges, including charges hidden from customers, are now kept on this device until sign-out. Nothing real was changed.${loaded.warning ? ` ${loaded.warning}` : ''}`,
    });
  }

  const shown = cleared
    ? { ok: false, message: 'You have been signed out, or the sign-in page was opened, since this page loaded. Reload this page before copying.' }
    : result;

  return (
    <div className={styles.form}>
      <h2>Practise with this product</h2>
      <p className={styles.hint}>
        Makes a copy in Practice to try prices on. The copy, with its real prices and charges, stays on this device until you sign out.
      </p>
      <div className={styles.actions}>
        <Button variant="outline" disabled={!hydrated || cleared} onClick={copy}>
          Try in Practice
        </Button>
      </div>
      <p className={shown?.ok ? styles.success : styles.quiet} role="status">
        {shown?.ok ? shown.message : ''}
      </p>
      {shown && !shown.ok ? (
        <p className={styles.error} role="alert">
          {shown.message}
        </p>
      ) : null}
      {shown?.ok ? (
        <p className={styles.links}>
          <Link href="/admin/playground?tab=products">Open practice products<LinkPending /></Link>
        </p>
      ) : null}
    </div>
  );
}
