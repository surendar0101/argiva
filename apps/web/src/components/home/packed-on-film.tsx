import styles from './packed-on-film.module.css';
import shared from './home.module.css';

/** The packing-film promise, in the words of brand content section 6. */
export function PackedOnFilm() {
  return (
    <section className={`${shared.section} ${styles.pack}`} aria-labelledby="pack-title">
      <div className={styles.inner}>
        <h2 id="pack-title" className={shared.h2}>
          We film your parcel being packed.
        </h2>
        <p>For transparency, ARGIVA records a video of the product packaging process and shares it with the customer along with the online invoice.</p>
      </div>
    </section>
  );
}
