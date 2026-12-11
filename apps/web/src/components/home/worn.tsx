import type { Picture } from '../../shop-content';
import { HomeButton } from './home-button';
import shared from './home.module.css';
import styles from './worn.module.css';

/** A worn picture with its credit as a small link, then a way to the lead collection. */
export function Worn({ picture, shop }: { picture: Picture | null; shop: { href: string; label: string } }) {
  return (
    <section className={shared.section} aria-labelledby="worn-title">
      <div className={`${shared.inner} ${styles.worn}`} data-picture={picture ? '' : undefined}>
        {picture ? (
          <figure className={styles.figure}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={picture.src} alt={picture.alt} width={picture.width} height={picture.height} loading="lazy" decoding="async" />
            {picture.credit ? (
              <figcaption className={styles.caption}>
                <a href={picture.credit.href} target="_blank" rel="noopener noreferrer" className={styles.credit}>
                  {picture.credit.text}
                </a>
              </figcaption>
            ) : null}
          </figure>
        ) : null}
        <div className={styles.text}>
          <h2 id="worn-title" className={shared.h2}>
            Some pieces become part of your everyday style.
          </h2>
          <HomeButton href={shop.href}>{shop.label}</HomeButton>
        </div>
      </div>
    </section>
  );
}
