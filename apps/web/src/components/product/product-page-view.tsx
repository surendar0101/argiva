import Link from 'next/link';
import type { ReactNode } from 'react';
import type { CatalogProduct, Category, ProductDetail } from '../../lib/catalog';
import { BrandFoot } from './brand-foot';
import { GoesWellWith } from './goes-well-with';
import { ProductDetailClient } from './product-detail-client';
import { ProductGallery } from './product-gallery';
import styles from './product-page-view.module.css';

/**
 * A product page between the header and the footer: the shop's, and the preview's, so the two cannot
 * drift apart. `children` is what only the shop's page adds (the details for search engines).
 */
export function ProductPageView({
  product,
  related,
  collections,
  whatsappNumber,
  children,
}: {
  product: ProductDetail;
  related: CatalogProduct[];
  collections: Category[];
  whatsappNumber: string | null;
  children?: ReactNode;
}) {
  return (
    <main className={styles.page}>
      {children}
      <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
        <ol>
          <li><Link href="/">Home</Link></li>
          <li><Link href="/collections">Collections</Link></li>
          <li><Link href={`/collections/${product.category.slug}`}>{product.category.name}</Link></li>
          <li aria-current="page">{product.name}</li>
        </ol>
      </nav>

      <ProductDetailClient
        product={product}
        whatsappNumber={whatsappNumber}
        gallery={<ProductGallery name={product.name} photos={product.photos} />}
      />
      <GoesWellWith pieces={related} />
      <BrandFoot collections={collections} />
    </main>
  );
}
