import { HomeButton } from './home-button';
import styles from './family.module.css';
import shared from './home.module.css';

/** Three lines of the family story, from brand content, and the way to the whole story. */
export function Family() {
  return (
    <section className={shared.section} aria-labelledby="family-title">
      <div className={`${shared.inner} ${styles.family}`}>
        <h2 id="family-title" className={shared.h2}>
          A legacy that deserves to shine.
        </h2>
        <ol className={styles.steps}>
          <li>
            <b>Our grandfather</b> built the foundations of our family’s silver jewellery business.
          </li>
          <li>
            <b>Our father</b> carried it forward, with a strong focus on anklet-making.
          </li>
          <li>
            <b>Now</b> we are taking the next step, bringing our family’s journey online.
          </li>
        </ol>
        <HomeButton href="/our-story">Get to know ARGIVA</HomeButton>
      </div>
    </section>
  );
}
