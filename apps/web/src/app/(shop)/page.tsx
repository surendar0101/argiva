import { getConfig } from '@argiva/config';
import { Divider } from '@argiva/ui';
import type { Metadata } from 'next';
import { Family } from '../../components/home/family';
import { GiftFinder } from '../../components/home/gift-finder';
import { NewPieces } from '../../components/home/new-pieces';
import { Opening, type OpeningCollection } from '../../components/home/opening';
import { PackedOnFilm } from '../../components/home/packed-on-film';
import { PriceShelves } from '../../components/home/price-shelves';
import { SilverGuide } from '../../components/home/silver-guide';
import { Worn } from '../../components/home/worn';
import { getCategories, getShopProducts } from '../../lib/catalog';
import { collectionShortName, leadFirst } from '../../lib/collection-copy';
import { openingPictureOf } from '../../lib/opening-pictures';
import { buildPageMetadata } from '../../lib/seo';
import { homeViewOf } from '../../lib/shop-view';
import { shopContent } from '../../shop-content';

export const metadata: Metadata = buildPageMetadata({
  description:
    'A family legacy, carried forward with a modern touch. Discover silver jewellery that brings together timeless traditions, contemporary elegance and meaningful moments.',
  path: '/',
});

/** The home page. The server decides everything it shows; only the opening's tap-to-change runs in the browser. */
export default async function HomePage() {
  const [categories, products] = await Promise.all([getCategories(), getShopProducts()]);
  const production = getConfig().appEnv === 'production';
  const view = homeViewOf(products, categories, shopContent.priceShelvesRupees);

  const collections: OpeningCollection[] = leadFirst(view.collections.map((one) => ({ ...one, slug: one.category.slug }))).map(({ category, photo }) => ({
    slug: category.slug,
    name: collectionShortName(category.name),
    picture: openingPictureOf(shopContent.openings[category.slug], photo, production),
  }));

  const lead = categories.find((category) => category.slug === shopContent.leadCollection);
  const worn = shopContent.wornPicture && (!shopContent.wornPicture.sample || !production) ? shopContent.wornPicture : null;

  return (
    <main>
      <Opening headline={shopContent.headline} collections={collections} />
      <NewPieces products={view.newest} />
      {view.newest.length > 0 ? <Divider context={{ page: 'home' }} /> : null}
      <Worn
        picture={worn}
        shop={lead ? { href: `/collections/${lead.slug}`, label: `Shop ${collectionShortName(lead.name).toLowerCase()}` } : { href: '/collections', label: 'Shop collections' }}
      />
      <PriceShelves shelves={view.shelves} />
      {view.newest.length > 0 ? <GiftFinder shelves={view.shelves} occasions={view.occasions} /> : null}
      <SilverGuide />
      <PackedOnFilm />
      <Family />
    </main>
  );
}
