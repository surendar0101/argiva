import { getConfig } from '@argiva/config';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Listing } from '../../../../components/catalog/listing';
import { getCategories, getProductsBySlug } from '../../../../lib/catalog';
import { getCollectionDescription } from '../../../../lib/collection-copy';
import { buildBreadcrumbJsonLd, buildItemListJsonLd, buildPageMetadata, serializeJsonLd, TAGLINE } from '../../../../lib/seo';
import { parseShopQuery, shopPageOf } from '../../../../lib/shop-view';
import styles from './page.module.css';

interface CollectionPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Pick<CollectionPageProps, 'params'>): Promise<Metadata> {
  const { slug } = await params;
  const category = (await getCategories()).find((one) => one.slug === slug);
  if (!category) return { robots: { index: false, follow: false } };
  return buildPageMetadata({
    title: category.name,
    description: getCollectionDescription(category) || TAGLINE,
    path: `/collections/${encodeURIComponent(category.slug)}`,
  });
}

export default async function CollectionPage({ params, searchParams }: CollectionPageProps) {
  const { slug } = await params;
  // The collections are read once for the whole page (the footer shares it); the products are the one other wait.
  const [categories, products, raw] = await Promise.all([getCategories(), getProductsBySlug(slug), searchParams]);
  const category = categories.find((one) => one.slug === slug);
  if (!category) notFound();

  // A collection page is one collection: the address's own `collection` means nothing here.
  const query = parseShopQuery(raw);
  delete query.collection;

  // Structured data says only what the page shows: the same breadcrumb and the same pieces.
  const basePath = `/collections/${category.slug}`;
  const { baseUrl, appEnv } = getConfig();
  const { items } = shopPageOf(products, query);
  const itemList = buildItemListJsonLd(items, baseUrl, appEnv === 'production');
  const jsonLd = [
    buildBreadcrumbJsonLd(
      [
        { name: 'Home', path: '/' },
        { name: 'Collections', path: '/collections' },
        { name: category.name, path: basePath },
      ],
      baseUrl,
    ),
    ...(itemList ? [itemList] : []),
  ];

  return (
    <Listing
      title={category.name}
      intro={getCollectionDescription(category)}
      before={
        <>
          {jsonLd.map((data, index) => (
            <script key={index} type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />
          ))}
          <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
            <ol>
              <li><Link href="/">Home</Link></li>
              <li><Link href="/collections">Collections</Link></li>
              <li aria-current="page">{category.name}</li>
            </ol>
          </nav>
        </>
      }
      products={products}
      query={query}
      basePath={basePath}
      showCollections={false}
      emptyMessage="There are no products in this collection yet."
    />
  );
}
