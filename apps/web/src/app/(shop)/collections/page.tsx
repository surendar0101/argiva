import type { Metadata } from 'next';
import Link from 'next/link';
import { getCategories, getShopProducts } from '../../../lib/catalog';
import { collectionShortName, getCollectionDescription, leadFirst } from '../../../lib/collection-copy';
import { buildPageMetadata } from '../../../lib/seo';
import { homeViewOf } from '../../../lib/shop-view';
import { shopContent, type Picture } from '../../../shop-content';
import styles from './page.module.css';

const INTRO = 'From delicate details to statement pieces, discover silver jewellery for every style, celebration and story.';

export const metadata: Metadata = buildPageMetadata({ title: 'Collections', description: INTRO, path: '/collections' });

/** The first sentence: one line for a tile. */
const oneLine = (text: string): string => /^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;

interface TileProps {
  href: string;
  name: string;
  line: string;
  picture: Picture | { src: string; srcSet?: string; alt: string; width: number; height: number; sample: boolean } | null;
}

function Tile({ href, name, line, picture }: TileProps) {
  return (
    <li>
      <Link className={styles.tile} href={href}>
        <span className={styles.picture} data-sample={picture?.sample ? '' : undefined}>
          {picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={picture.src}
              srcSet={'srcSet' in picture ? picture.srcSet : undefined}
              sizes="(min-width: 60rem) 33vw, 50vw"
              alt={picture.alt}
              width={picture.width}
              height={picture.height}
              loading="lazy"
              decoding="async"
            />
          ) : null}
        </span>
        <span className={styles.name}>{name}</span>
        <span className={styles.line}>{line}</span>
      </Link>
    </li>
  );
}

export default async function CollectionsPage() {
  const [categories, products] = await Promise.all([getCategories(), getShopProducts()]);
  const { collections } = homeViewOf(products, categories, []);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>Find Your Everyday Silver.</h1>
        <p>{INTRO}</p>
      </header>
      {categories.length > 0 ? (
        <ul className={styles.list}>
          {leadFirst(collections.map((one) => ({ ...one, slug: one.category.slug }))).map(({ category, photo }) => (
            <Tile
              key={category.id}
              href={`/collections/${category.slug}`}
              name={collectionShortName(category.name)}
              line={oneLine(getCollectionDescription(category))}
              picture={photo ?? shopContent.openings[category.slug] ?? null}
            />
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>Collections are being prepared. Please check back soon.</p>
      )}
      <Link className={styles.all} href="/shop">
        <span className={styles.name}>All silver</span>
        <span className={styles.line}>Every silver piece in the shop, in one place.</span>
        <span className={styles.arrow} aria-hidden="true">→</span>
      </Link>
    </main>
  );
}
