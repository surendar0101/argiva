import { getConfig } from '@argiva/config';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AskOnWhatsapp, GENERAL_QUESTION } from '../../../components/shop/ask-on-whatsapp';
import { ProductTile } from '../../../components/shop/product-tile';
import { getCategories, getShopProducts } from '../../../lib/catalog';
import { collectionShortName, leadFirst } from '../../../lib/collection-copy';
import { buildPageMetadata, SITE_NAME, TAGLINE } from '../../../lib/seo';
import { homeViewOf } from '../../../lib/shop-view';
import { getWhatsapp } from '../../../server/shop-settings';
import styles from './page.module.css';

export const metadata: Metadata = buildPageMetadata({
  title: 'Links',
  description: 'Follow our journey for new arrivals, collection highlights, styling inspiration and updates from our family business.',
  path: '/links',
});

/** The one address for a social profile: the newest pieces, the collections and how to reach us. */
export default async function LinksPage() {
  const [categories, products, whatsapp] = await Promise.all([getCategories(), getShopProducts(), getWhatsapp()]);
  const { newest } = homeViewOf(products, categories, []);
  const instagramUrl = getConfig().instagramUrl;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>{SITE_NAME}</h1>
        <p>{TAGLINE}</p>
      </header>

      {newest.length > 0 ? (
        <section aria-labelledby="newest-heading">
          <h2 id="newest-heading">Find your everyday silver.</h2>
          <ul className={styles.grid}>
            {newest.map((product) => (
              <li key={product.id}>
                <ProductTile product={product} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <nav aria-labelledby="collections-heading">
        <h2 id="collections-heading">Collections</h2>
        <ul className={styles.list}>
          {leadFirst(categories).map((category) => (
            <li key={category.id}>
              <Link className={styles.row} href={`/collections/${category.slug}`}>
                {collectionShortName(category.name)}
              </Link>
            </li>
          ))}
          <li>
            <Link className={styles.row} href="/shop">
              All silver
            </Link>
          </li>
        </ul>
      </nav>

      <div className={styles.reach}>
        <AskOnWhatsapp number={whatsapp?.number} message={GENERAL_QUESTION} />
        {instagramUrl ? (
          <a className={styles.row} href={instagramUrl} rel="noopener noreferrer" target="_blank">
            Instagram: @argiva_silvers
          </a>
        ) : (
          <p>Instagram: @argiva_silvers</p>
        )}
      </div>
    </main>
  );
}
