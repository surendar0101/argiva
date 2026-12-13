import { getConfig } from '@argiva/config';
import Link from 'next/link';
import type { Category } from '../../lib/catalog';
import { collectionShortName, leadFirst } from '../../lib/collection-copy';
import { TAGLINE } from '../../lib/seo';
import styles from './brand-foot.module.css';

// First sentence of the positioning statement, docs/brand-content.md section 1.
const POSITIONING =
  'ARGIVA Silvers is a third-generation family silver jewellery business bringing traditional craftsmanship into the modern world.';

/** The end of a product page, so a visitor who came from Instagram still sees whose shop this is. */
export function BrandFoot({ collections }: { collections: Category[] }) {
  const instagramUrl = getConfig().instagramUrl;
  return (
    <section className={styles.foot} aria-labelledby="brand-foot-heading">
      <h2 id="brand-foot-heading" className={styles.tagline}>
        {TAGLINE}
      </h2>
      <p className={styles.line}>{POSITIONING}</p>
      {collections.length > 0 ? (
        <nav aria-label="Collections">
          <ul className={styles.list}>
            {leadFirst(collections).map((collection) => (
              <li key={collection.id}>
                <Link href={`/collections/${collection.slug}`} className={styles.link}>
                  {collectionShortName(collection.name)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      <ul className={styles.list}>
        <li>
          <Link href="/shop" className={styles.link}>
            Shop all silver
          </Link>
        </li>
        <li>
          <Link href="/our-story" className={styles.link}>
            Get to know ARGIVA
          </Link>
        </li>
        {instagramUrl ? (
          <li>
            <a
              href={instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.link}
              aria-label="Follow us on Instagram"
            >
              Instagram
            </a>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
