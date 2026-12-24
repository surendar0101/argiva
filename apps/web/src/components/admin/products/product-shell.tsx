import Link from 'next/link';
import type { ReactNode } from 'react';
import { PRODUCT_STEPS, type ProductStep } from '../../../lib/product-steps';
import { STATE_LABELS, STATE_TONES } from '../../../lib/product-labels';
import { BackToProducts } from '../../../modules/products/list/back-link';
import type { ProductView } from '../../../server/admin/product-reads';
import type { Viewer } from '../../../server/auth/guard';
import { archiveProductAction, copyProductAction, restoreProductAction } from '../../../app/admin/(signed-in)/products/actions';
import { PageHeader } from '../frame/page-header';
import { LinkPending } from '../frame/waiting';
import styles from '../admin.module.css';
import { ProductActionButtons } from './product-action-buttons';
import own from './products.module.css';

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

/** One step of a product: its code and state, the steps, then the step itself. */
export function ProductShell({ viewer, product, step, children }: { viewer: Viewer; product: ProductView; step: ProductStep; children: ReactNode }) {
  return (
    <>
      <PageHeader title={product.name} />
      <p className={styles.links}>
        <BackToProducts viewer={{ id: viewer.id, role: viewer.role }} />
      </p>
      <ul className={styles.facts}>
        <li>{product.code}</li>
        <li data-tone={STATE_TONES[product.state]}>{STATE_LABELS[product.state]}</li>
      </ul>
      <nav aria-label="Product steps">
        <ol className={own.steps}>
          {PRODUCT_STEPS.map(([id, label, path]) => (
            <li key={id}>
              <Link href={`/admin/products/${product.id}${path}`} aria-current={id === step ? 'step' : undefined}>
                {label}
                <LinkPending />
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
    </>
  );
}
