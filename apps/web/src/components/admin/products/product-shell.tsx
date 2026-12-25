import Link from 'next/link';
import type { ReactNode } from 'react';
import { STATE_LABELS, STATE_TONES } from '../../../lib/product-labels';
import { BackToProducts } from '../../../modules/products/list/back-link';
import type { ProductView } from '../../../server/admin/product-reads';
import type { Viewer } from '../../../server/auth/guard';
import { archiveProductAction, copyProductAction, restoreProductAction } from '../../../app/admin/(signed-in)/products/actions';
import { PageHeader } from '../frame/page-header';
import { LinkPending } from '../frame/waiting';
import styles from '../admin.module.css';
import { ProductActionButtons } from './product-action-buttons';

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

/** A page beside the product page: its code and state, the way back, then the page itself. */
export function ProductShell({ viewer, product, children }: { viewer: Viewer; product: ProductView; children: ReactNode }) {
  return (
    <>
      <PageHeader title={product.name} />
      <p className={styles.links}>
        <Link href={`/admin/products/${product.id}`}>
          Back to the product
          <LinkPending />
        </Link>
        <BackToProducts viewer={{ id: viewer.id, role: viewer.role }} />
      </p>
      <ul className={styles.facts}>
        <li>{product.code}</li>
        <li data-tone={STATE_TONES[product.state]}>{STATE_LABELS[product.state]}</li>
      </ul>
      {product.state === 'archived' ? (
        <div className={styles.notice}>
          <p>This product is archived, so nothing on it can be changed. Bring it back first, or copy it.</p>
          <ProductActions product={product} role={viewer.role} />
        </div>
      ) : null}
      {children}
    </>
  );
}
