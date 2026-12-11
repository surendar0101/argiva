import { formatInr, formatWeight } from '../../lib/format';
import type { ImageData } from '../../types';
import { Price } from '../Price/Price';
import { PurityBadge, type PurityTone } from '../PurityBadge/PurityBadge';
import styles from './ProductCard.module.css';

export type ProductCardProps = {
  href: string;
  name: string;
  image?: ImageData;
  /** null when no price can be shown, for example while the silver rate is unconfirmed. */
  pricePaise: number | null;
  /** Left out when the product does not show its weight. */
  weightGrams?: number;
  /** The photo is a stand-in, not the real piece: say so. */
  sample?: boolean;
  /** The normal price, only while a lower price is shown. */
  wasPaise?: number | null;
  /** The price is the lowest of several. */
  from?: boolean;
  finish: string;
  purity: { label: string; tone: PurityTone };
};

export function ProductCard({ href, name, image, sample, pricePaise, weightGrams, wasPaise, from, finish, purity }: ProductCardProps) {
  return (
    <article className={styles.card}>
      <div className={styles.media}>
        {image ? (
          <img
            src={image.src}
            srcSet={image.srcSet}
            sizes={image.srcSet ? image.sizes : undefined}
            alt={image.alt}
            width={image.width}
            height={image.height}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className={styles.placeholder} role="img" aria-label={`${name} photograph coming soon`}>
            Photograph coming soon
          </div>
        )}
        {image && sample ? <span className={styles.sample}>Sample</span> : null}
        <div className={styles.badge}><PurityBadge {...purity} /></div>
      </div>
      <h3 className={styles.name}>
        <a href={href} className={styles.link}>{name}</a>
      </h3>
      <p className={styles.meta}>
        <span>{weightGrams === undefined ? finish : `${formatWeight(weightGrams)} · ${finish}`}</span>
        {pricePaise === null ? (
          <span>Price unavailable</span>
        ) : (
          <span className={styles.price}>
            {wasPaise != null && (
              <s className={styles.was}>
                <span className={styles.hidden}>Was </span>
                {formatInr(wasPaise)}
              </s>
            )}
            {from && <span>From </span>}
            <Price paise={pricePaise} />
          </span>
        )}
      </p>
    </article>
  );
}
