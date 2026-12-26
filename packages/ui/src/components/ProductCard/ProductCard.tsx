import type { CSSProperties, ElementType, ReactNode } from 'react';
import { formatInr, formatWeight } from '../../lib/format';
import type { ImageData } from '../../types';
import { Price } from '../Price/Price';
import { PurityBadge, type PurityTone } from '../PurityBadge/PurityBadge';
import styles from './ProductCard.module.css';

export type ProductCardProps = {
  /** Left out for a picture of a card that leads nowhere. */
  href?: string | undefined;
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
  /** What the name links with, for example the router's link. Defaults to a plain `a`. */
  link?: ElementType;
  /** A control that sits on the picture's lower edge, above the card's link, never inside it. */
  action?: ReactNode;
  /** Keeps the room an action would take, so names line up in a row where some tiles have none. */
  keepActionRoom?: boolean;
  /** Says "Sold out" in place of the price. */
  soldOut?: boolean;
  /** Writes the silver label as a line of text with the weight, with no stamped badge. */
  labelAsText?: boolean;
  /** Shown in place of the picture while a pointer hovers over it. Only loaded on devices that can hover. */
  hoverImage?: ImageData;
  /** For a tile on the first screen: its picture loads at once, ahead of the others. */
  eager?: boolean | undefined;
  /** The name's heading level: h2 where the tiles sit right under the page's title. */
  titleAs?: 'h2' | 'h3' | undefined;
};

export function ProductCard({
  href,
  name,
  image,
  sample,
  pricePaise,
  weightGrams,
  wasPaise,
  from,
  finish,
  purity,
  link: Link = 'a',
  action,
  keepActionRoom,
  soldOut,
  labelAsText,
  hoverImage,
  eager,
  titleAs: Title = 'h3',
}: ProductCardProps) {
  const facts = weightGrams === undefined ? purity.label : `${purity.label}, ${formatWeight(weightGrams)}`;
  return (
    <article className={styles.card} data-action={action ? '' : undefined} data-room={action || keepActionRoom ? '' : undefined}>
      <div className={styles.media} data-fit={sample ? 'contain' : 'cover'}>
        {image ? (
          <img
            src={image.src}
            srcSet={image.srcSet}
            sizes={image.srcSet ? image.sizes : undefined}
            alt={image.alt}
            width={image.width}
            height={image.height}
            loading={eager ? 'eager' : 'lazy'}
            fetchPriority={eager ? 'high' : undefined}
            decoding="async"
          />
        ) : (
          <div className={styles.placeholder} role="img" aria-label={`${name} photograph coming soon`}>
            Photograph coming soon
          </div>
        )}
        {image && hoverImage ? (
          <span
            className={styles.hover}
            aria-hidden="true"
            style={{ '--card-hover-image': `url(${JSON.stringify(hoverImage.src)})` } as CSSProperties}
          />
        ) : null}
        {image && sample ? <span className={styles.sample}>Sample</span> : null}
        {labelAsText ? null : <div className={styles.badge}><PurityBadge {...purity} /></div>}
      </div>
      {action ? <div className={styles.action}>{action}</div> : null}
      <Title className={styles.name}>
        {href === undefined ? name : <Link href={href} className={styles.link}>{name}</Link>}
      </Title>
      {labelAsText ? <p className={styles.facts}>{facts}</p> : null}
      <p className={styles.meta}>
        {labelAsText ? null : <span>{weightGrams === undefined ? finish : `${formatWeight(weightGrams)} · ${finish}`}</span>}
        {soldOut ? (
          <span className={styles.soldOut}>Sold out</span>
        ) : pricePaise === null ? (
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
