/** A section of the product page, with when its fields were last saved beside its title. */
import { useSaidWords } from '../nav';
import { useEffect, type ReactNode } from 'react';
import { Sheet } from '../../../components/admin/frame/more-sheet';
import { clock } from '../list/words';
import type { FieldName } from '../saves/engine';
import { useSaves } from '../saves/use-field';
import { useSyncExternalStore } from 'react';
import styles from './page.module.css';

export type SectionName = 'photos' | 'basics' | 'sizes' | 'price' | 'details' | 'publish';
export const sectionId = (name: SectionName): string => `section-${name}`;

/** "Saved" for a moment after a save, then the time of the newest one. */
export function SectionSaved({ name, fields }: { name: SectionName; fields: readonly FieldName[] }) {
  const engine = useSaves();
  const read = () => {
    const all = fields.map((field) => engine.field(field));
    if (all.some((field) => field.state === 'saved')) return 'Saved';
    const newest = all.flatMap((field) => (field.savedAt ? [field.savedAt] : [])).sort().at(-1);
    return newest ? `Saved ${clock(new Date(newest))}` : '';
  };
  const words = useSaidWords()(useSyncExternalStore(engine.subscribe, read, read));
  return (
    <span className={styles.sectionSaved} data-testid={`saved-${name}`}>
      {words.endsWith('Saved') ? <span aria-hidden="true">✓</span> : null}
      {words}
    </span>
  );
}

export function Section({
  name,
  title,
  fields,
  children,
}: {
  name: SectionName;
  title: string;
  fields?: readonly FieldName[];
  children: ReactNode;
}) {
  // The page arrives after the browser has looked for the address's "#section-…", as after the
  // redirect from an old step page, so the section named there brings itself into view.
  useEffect(() => {
    if (window.location.hash === `#${sectionId(name)}`) document.getElementById(sectionId(name))?.scrollIntoView?.({ block: 'start' });
  }, [name]);
  return (
    <section className={styles.section} id={sectionId(name)} aria-labelledby={`${sectionId(name)}-title`}>
      <div className={styles.sectionHead}>
        <h2 id={`${sectionId(name)}-title`} tabIndex={-1}>
          {title}
        </h2>
        {fields ? <SectionSaved name={name} fields={fields} /> : null}
      </div>
      {children}
    </section>
  );
}

/** The "?" beside a label, where the reason matters. */
export function Why({ about, children }: { about: string; children: ReactNode }) {
  return (
    <Sheet title={about} trigger="?" triggerLabel={`Why: ${about}`} triggerClass={styles.why}>
      <p className={styles.whyText}>{children}</p>
    </Sheet>
  );
}
