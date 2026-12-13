import { getConfig } from '@argiva/config';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BrandFoot } from '../../../../components/product/brand-foot';
import { GoesWellWith } from '../../../../components/product/goes-well-with';
import { ProductDetailClient } from '../../../../components/product/product-detail-client';
import { ProductGallery } from '../../../../components/product/product-gallery';
import { getProductPage } from '../../../../lib/catalog';
import {
  buildBreadcrumbJsonLd,
  buildProductJsonLd,
  buildProductMetadata,
  serializeJsonLd,
} from '../../../../lib/seo';
import { getWhatsapp } from '../../../../server/shop-settings';
import styles from './page.module.css';

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  // getProductPage is cached per request, so the page below does not read the database again.
  const data = await getProductPage(slug);

  if (!data) {
    return { robots: { index: false, follow: false } };
  }

  return buildProductMetadata(data.product, getConfig().appEnv === 'production');
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { slug } = await params;
  // Started together, so the page waits for the slower of the two, not both.
  const [data, whatsapp] = await Promise.all([getProductPage(slug), getWhatsapp()]);

  if (!data) {
    notFound();
  }

  const { product, related, collections } = data;

  const baseUrl = getConfig().baseUrl;
  const productJsonLd = buildProductJsonLd(product, baseUrl, getConfig().appEnv === 'production');
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    [
      { name: 'Home', path: '/' },
      { name: 'Collections', path: '/collections' },
      { name: product.category.name, path: `/collections/${encodeURIComponent(product.category.slug)}` },
      { name: product.name, path: `/products/${encodeURIComponent(product.slug)}` },
    ],
    baseUrl,
  );

  return (
    <main className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(productJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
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
        whatsappNumber={whatsapp?.number ?? null}
        gallery={<ProductGallery name={product.name} photos={product.photos} />}
      />
      <GoesWellWith pieces={related} />
      <BrandFoot collections={collections} />
    </main>
  );
}
