import { getConfig } from '@argiva/config';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProductPageView } from '../../../../components/product/product-page-view';
import { getProductPage } from '../../../../lib/catalog';
import {
  buildBreadcrumbJsonLd,
  buildProductJsonLd,
  buildProductMetadata,
  serializeJsonLd,
} from '../../../../lib/seo';
import { getWhatsapp } from '../../../../server/shop-settings';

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
    <ProductPageView
      product={product}
      related={related}
      collections={collections}
      whatsappNumber={whatsapp?.number ?? null}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(productJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
    </ProductPageView>
  );
}
