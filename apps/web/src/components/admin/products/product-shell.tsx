import Link from 'next/link';
import type { ReactNode } from 'react';
import { STATE_LABELS } from '../../../lib/product-labels';
import type { ProductView } from '../../../server/admin/product-reads';
import type { Viewer } from '../../../server/auth/guard';
import { archiveProductAction, copyProductAction, restoreProductAction } from '../../../app/admin/products/actions';
import { AdminShell } from '../admin-shell';
import styles from '../admin.module.css';
import { ProductActionButtons } from './product-action-buttons';
import own from './products.module.css';

const STEPS = [
  ['details', '1 Details', ''],
  ['sizes', '2 Sizes and pieces', '/sizes'],
  ['price', '3 Price', '/price'],
  ['check', '4 Check', '/check'],
] as const;

export type Step = (typeof STEPS)[number][0];

/** Copy, and archive or restore, as far as this role may. */
export function ProductActions({ product, role }: { product: ProductView; role: string }) {
  return (
    <ProductActionButtons
      product={product}
      role={role}
      copy={copyProductAction}
      archive={archiveProductAction}
      restore={restoreProductAction}
    />
  );
}

/** One step of a product: its code and state, the four steps, then the step itself. */
export function ProductShell({ viewer, product, step, children }: { viewer: Viewer; product: ProductView; step: Step; children: ReactNode }) {
  return (
    <AdminShell viewer={viewer} current="products" title={product.name}>
      <p className={styles.links}>
        <Link href="/admin/products">Back to products</Link>
      </p>
      <ul className={styles.facts}>
        <li>{product.code}</li>
        <li>{STATE_LABELS[product.state]}</li>
      </ul>
      <nav aria-label="Product steps">
        <ol className={own.steps}>
          {STEPS.map(([id, label, path]) => (
            <li key={id}>
              <Link href={`/admin/products/${product.id}${path}`} aria-current={id === step ? 'step' : undefined}>
                {label}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      {product.state === 'archived' ? (
        <div className={styles.notice}>
          <p>This product is archived, so nothing on it can be changed. Restore it first, or copy it.</p>
          {step === 'check' ? null : <ProductActions product={product} role={viewer.role} />}
        </div>
      ) : null}
      {children}
    </AdminShell>
  );
}
