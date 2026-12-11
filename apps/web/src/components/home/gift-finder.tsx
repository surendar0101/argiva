import { formatInr } from '@argiva/ui';
import shared from './home.module.css';
import styles from './gift-finder.module.css';

const WHO = ['Mother', 'Sister', 'Friend', 'Myself'];

function Question({ legend, name, options }: { legend: string; name: string; options: { value: string; label: string }[] }) {
  return (
    <fieldset className={styles.question}>
      <legend>{legend}</legend>
      <div className={styles.chips}>
        {options.map((option) => (
          <label key={option.value}>
            <input type="radio" name={name} value={option.value} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * A plain GET form to the shop: who it is for, the occasion and how much. No script. The amounts
 * and occasions are the ones the shop really has, so no answer leads to an empty page.
 */
export function GiftFinder({ shelves, occasions }: { shelves: readonly number[]; occasions: readonly string[] }) {
  return (
    <section className={`${shared.section} ${styles.gift}`} aria-labelledby="gift-title">
      <div className={`${shared.inner} ${styles.layout}`}>
        <div className={styles.copy}>
          <h2 id="gift-title" className={shared.h2}>
            A little silver. A lot of meaning.
          </h2>
          <p>Find a piece that feels like you, or choose something special for someone you love.</p>
        </div>
        <form method="get" action="/shop">
          <Question legend="Who is it for?" name="for" options={WHO.map((who) => ({ value: who.toLowerCase(), label: who }))} />
          {occasions.length > 0 ? (
            <Question legend="What is the occasion?" name="occasion" options={occasions.map((one) => ({ value: one, label: one }))} />
          ) : null}
          {shelves.length > 0 ? (
            <Question
              legend="How much would you like to spend?"
              name="max"
              options={shelves.map((rupees) => ({ value: String(rupees), label: `Under ${formatInr(rupees * 100)}` }))}
            />
          ) : null}
          <button type="submit" className={shared.button} data-tone="light">
            Show gifts
          </button>
        </form>
      </div>
    </section>
  );
}
