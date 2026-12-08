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
import type { ProductChoices } from '../../products/choices';
import { useHydrated } from '../../use-hydrated';
import { deviceStorage } from '../practice-store';
import { copyRealProduct } from './copy-real';
import { loadProducts, saveProducts } from './store';

export function TryInPlayground({ role, product, choices }: { role: AdminRole; product: ProductView; choices: ProductChoices }) {
  const hydrated = useHydrated();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  function copy() {
    const storage = deviceStorage();
    const loaded = loadProducts(storage);
    const outcome = copyRealProduct(loaded.state, role, product, choices);
    if (!outcome.ok) return setResult({ ok: false, message: outcome.message });
    const problem = saveProducts(storage, outcome.state);
    if (problem) return setResult({ ok: false, message: problem });
    const copied = outcome.state.products.find((one) => one.id === outcome.id)!;
    setResult({
      ok: true,
      message: `Copied “${copied.name}” (${copied.code}) into practice, with its sizes, pieces, stock, silver category and lists. Its real saved prices and charges, including charges hidden from customers, are now kept on this device. Nothing real was changed.${loaded.warning ? ` ${loaded.warning}` : ''}`,
    });
  }

  return (
    <div className={styles.form}>
      <h2>Practise with this product</h2>
      <p className={styles.hint}>
        Makes a copy in the playground to try prices on. The copy, with its real prices and charges, stays on this device.
      </p>
      <div className={styles.actions}>
        <Button variant="outline" disabled={!hydrated} onClick={copy}>
          Try in playground
        </Button>
      </div>
      <p className={result?.ok ? styles.success : styles.quiet} role="status">
        {result?.ok ? result.message : ''}
      </p>
      {result && !result.ok ? (
        <p className={styles.error} role="alert">
          {result.message}
        </p>
      ) : null}
      {result?.ok ? (
        <p className={styles.links}>
          <Link href="/admin/playground?tab=products">Open practice products</Link>
        </p>
      ) : null}
    </div>
  );
}
