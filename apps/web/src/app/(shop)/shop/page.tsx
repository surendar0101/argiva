import type { Metadata } from 'next';
import { Listing } from '../../../components/catalog/listing';
import { getShopProducts } from '../../../lib/catalog';
import { buildPageMetadata } from '../../../lib/seo';
import { giftHeading, parseShopQuery } from '../../../lib/shop-view';

interface ShopPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const introOf = (title: string) => (title === 'All silver' ? 'Every silver piece in the shop.' : 'A little silver. A lot of meaning.');

/** A gift list has its own title; the address named to search engines is always the whole shop. */
export async function generateMetadata({ searchParams }: ShopPageProps): Promise<Metadata> {
  const title = giftHeading(parseShopQuery(await searchParams).giftFor);
  return buildPageMetadata({ title, description: introOf(title), path: '/shop' });
}

/** Every silver piece, filtered by the address: the collections, a gift for someone, a price. */
export default async function ShopPage({ searchParams }: ShopPageProps) {
  const [products, raw] = await Promise.all([getShopProducts(), searchParams]);
  const query = parseShopQuery(raw);
  const title = giftHeading(query.giftFor);

  return (
    <Listing
      title={title}
      intro={introOf(title)}
      products={products}
      query={query}
      basePath="/shop"
      showCollections
      emptyMessage="Our silver is being prepared. Please check back soon."
    />
  );
}
