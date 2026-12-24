/** A phone's way to a section: the names, each with a tick when nothing needed is missing there. */
import { useSyncExternalStore } from 'react';
import { useSaves } from '../saves/use-field';
import type { PageProduct } from './page-product';
import styles from './page.module.css';
import { sectionId, type SectionName } from './section';
import { BASICS } from './words';

const filled = (value: unknown): boolean =>
  typeof value === 'object' && value !== null ? Object.values(value).every(filled) : typeof value === 'string' && value.trim() !== '';

export function JumpStrip({ product }: { product: PageProduct }) {
  const engine = useSaves();
  // As typed, so that the tick does not wait for a reload of the page.
  const read = () => BASICS.every((name) => filled(engine.field(name).value));
  const basics = useSyncExternalStore(engine.subscribe, read, read);
  const places: [SectionName, string, boolean | null][] = [
    ['photos', 'Photos', !product.missing.includes('photo')],
    ['basics', 'Basics', basics],
    ['sizes', 'Stock', product.sizeCount > 0],
    ['price', 'Price', !product.missing.includes('priced_stock')],
    ['details', 'More', null],
  ];
  return (
    <nav aria-label="Sections" className={styles.jump}>
      {places.map(([name, words, done]) => (
        <a
          key={name}
          href={`#${sectionId(name)}`}
          className={styles.jumpLink}
          onClick={() => {
            if (name === 'details') document.querySelector(`#${sectionId(name)} details`)?.setAttribute('open', '');
          }}
        >
          {done === null ? null : (
            <span aria-hidden="true" className={styles.dot} data-done={done || undefined}>
              {done ? '✓' : ''}
            </span>
          )}
          {words}
          {done === null ? null : <span className="argiva-visually-hidden">{done ? ', done' : ', not done'}</span>}
        </a>
      ))}
    </nav>
  );
}
