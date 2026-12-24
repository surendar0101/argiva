/** A phone's way to a section: the names, each with a tick when nothing needed is missing there. */
import { useSyncExternalStore, type MouseEvent } from 'react';
import { useSaves } from '../saves/use-field';
import type { PageProduct } from './page-product';
import styles from './page.module.css';
import { sectionId, type SectionName } from './section';
import { BASICS } from './words';

export const filled = (value: unknown): boolean =>
  typeof value === 'object' && value !== null ? Object.values(value).every(filled) : typeof value === 'string' && value.trim() !== '';

/**
 * Goes to a section without a history step: with one, "Leave without saving" would only take that
 * step back. Without scripts the plain link does it.
 */
function go(event: MouseEvent, name: SectionName) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const section = document.getElementById(sectionId(name));
  if (!section) return;
  event.preventDefault();
  if (name === 'details') section.querySelector('details')?.setAttribute('open', '');
  section.scrollIntoView?.({ block: 'start' });
  document.getElementById(`${sectionId(name)}-title`)?.focus({ preventScroll: true });
}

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
          onClick={(event) => go(event, name)}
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
