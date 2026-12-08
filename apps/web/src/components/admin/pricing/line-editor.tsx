'use client';

import type { ChargeBasis, ChargeLine } from '@argiva/pricing';
import { Button } from '@argiva/ui';
import { useEffect, useRef, useState } from 'react';
import { BASIS_LABELS, options, PERCENT_OF_LABELS } from '../../../lib/pricing-labels';
import { MAX_LINES } from '../../../lib/pricing-limits';
import { percentText, rupeesText } from '../../../lib/rupees';
import { CheckboxField, Field, SelectField } from '../admin-form';
import styles from '../admin.module.css';
import { useHydrated } from '../use-hydrated';

export interface TemplateChoice {
  id: string;
  name: string;
  lines: ChargeLine[];
}

/** One charge on screen. The boxes keep what is typed; `basis` decides which boxes there are. */
interface Entry {
  id: string;
  basis: ChargeBasis | '';
  /** What the number in the box means, from the last basis chosen. */
  kind: Kind | null;
  start: ChargeLine | null;
}

type Kind = 'rupees' | 'percent';
const kindOf = (basis: ChargeBasis): Kind => (basis === 'percent' ? 'percent' : 'rupees');
const entryFor = (line: ChargeLine): Entry => ({ id: line.id, basis: line.basis, kind: kindOf(line.basis), start: line });

/** A new entry for a charge. `randomUUID` is missing on plain network addresses; this is not. */
const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

const VALUE: Record<ChargeBasis | '', { label: string; hint: string }> = {
  '': { label: 'Amount', hint: 'Choose how it is worked out first, then enter the number.' },
  fixed: { label: 'Amount (rupees)', hint: 'The set amount added to the price, for example 300 or 1,200.50.' },
  per_gram: { label: 'Rupees per gram', hint: 'The amount added for each gram of weight, for example 20 or 12.50.' },
  percent: { label: 'Percentage', hint: 'For example 3 or 2.5. Leave out the % sign.' },
};

const startValue = (line: ChargeLine | null) =>
  !line ? '' : line.basis === 'percent' ? percentText(line.value) : rupeesText(line.value);

type Focus = { id: string; part: 'name' | 'up' | 'down' } | { part: 'add' };

/** The list of charges in a category or template: add, copy from a template, reorder and remove. */
export function LineEditor({
  initial,
  templates,
  onEdit,
  removedMessage = 'It is only gone once you save.',
  headingLevel: Heading = 'h2',
  heading = 'Charges',
}: {
  initial: ChargeLine[];
  templates?: TemplateChoice[];
  /** Called once the boxes on screen reflect an added, moved, removed or re-chosen charge. */
  onEdit?: () => void;
  /** Said after removing a charge. */
  removedMessage?: string;
  headingLevel?: 'h2' | 'h4';
  heading?: string;
}) {
  const [entries, setEntries] = useState<Entry[]>(() => initial.map(entryFor));
  const [said, setSaid] = useState('');
  const [problem, setProblem] = useState('');
  const [chosen, setChosen] = useState('');
  const hydrated = useHydrated();
  const list = useRef<HTMLDivElement>(null);
  const focus = useRef<Focus | null>(null);
  const edited = useRef(false);

  useEffect(() => {
    if (!edited.current) return;
    edited.current = false;
    onEdit?.();
  }, [entries, onEdit]);

  useEffect(() => {
    const wanted = focus.current;
    if (!wanted) return;
    focus.current = null;
    const selector = wanted.part === 'add' ? '[data-focus="add"]' : `[data-focus="${wanted.id}-${wanted.part}"]`;
    list.current?.querySelector<HTMLElement>(selector)?.focus();
  }, [entries]);

  function change(next: Entry[], message: string, then: Focus) {
    focus.current = then;
    edited.current = true;
    setProblem('');
    setSaid(message);
    setEntries(next);
  }

  function add() {
    if (entries.length >= MAX_LINES) return setProblem(`Use at most ${MAX_LINES} charges.`);
    const id = newId();
    change([...entries, { id, basis: '', kind: null, start: null }], `Charge ${entries.length + 1} added.`, { id, part: 'name' });
  }

  function copy() {
    const template = templates?.find((one) => one.id === chosen);
    if (!template) return setProblem('Choose a template first.');
    if (entries.length + template.lines.length > MAX_LINES) {
      return setProblem(`That would make more than ${MAX_LINES} charges. Remove some charges first.`);
    }
    if (template.lines.length === 0) return setProblem('That template has no charges.');
    // Copies, each with its own new entry: the template is not linked.
    const copies = template.lines.map((line) => entryFor({ ...line, id: newId() }));
    const count = copies.length === 1 ? '1 charge' : `${copies.length} charges`;
    change([...entries, ...copies], `Added ${count} from ${template.name}.`, { id: copies[0]!.id, part: 'name' });
  }

  /** A number typed as a percentage must never be read as rupees, or the other way round. */
  function chooseBasis(entry: Entry, number: number, basis: Entry['basis']) {
    const kind = basis ? kindOf(basis) : entry.kind;
    if (entry.kind && kind !== entry.kind) {
      const box = list.current?.querySelector<HTMLInputElement>(`input[name="line-${entry.id}-value"]`);
      if (box?.value) {
        box.value = '';
        setSaid(`The number for charge ${number} was cleared. Enter it again.`);
      }
    }
    edited.current = true;
    setEntries((all) => all.map((one) => (one.id === entry.id ? { ...one, basis, kind } : one)));
  }

  function move(index: number, by: -1 | 1) {
    const to = index + by;
    if (to < 0 || to >= entries.length) return;
    const next = [...entries];
    const [entry] = next.splice(index, 1);
    next.splice(to, 0, entry!);
    change(next, `Charge moved to position ${to + 1}.`, { id: entry!.id, part: by < 0 ? 'up' : 'down' });
  }

  function remove(index: number) {
    change(
      entries.filter((_, at) => at !== index),
      `Charge ${index + 1} removed. ${removedMessage}`,
      { part: 'add' },
    );
  }

  return (
    <div ref={list} className={styles.form}>
      <Heading>{heading}</Heading>
      <p className={styles.hint}>
        Charges are added to the silver value in this order. A percentage can include the charges above it.
      </p>
      {entries.length === 0 ? <p>No charges.</p> : null}
      {entries.map((entry, index) => {
        const name = (part: string) => `line-${entry.id}-${part}`;
        // What each button is about, for the buttons below and for putting the focus back.
        const button = (part: 'up' | 'down' | 'remove') => ({
          variant: 'outline' as const,
          disabled: !hydrated,
          'data-focus': `${entry.id}-${part}`,
        });
        const which = <span className="argiva-visually-hidden">charge {index + 1}</span>;
        return (
          <fieldset key={entry.id} className={styles.line}>
            <legend>Charge {index + 1}</legend>
            <input type="hidden" name="lineId" value={entry.id} />
            <Field
              name={name('name')}
              label="Charge name"
              hint="What this charge is for, for example Making charge."
              defaultValue={entry.start?.name ?? ''}
              autoComplete="off"
              data-focus={`${entry.id}-name`}
            />
            <SelectField
              name={name('basis')}
              label="Worked out as"
              hint="A set amount, an amount for each gram, or a percentage."
              defaultValue={entry.basis}
              onChange={(event) => chooseBasis(entry, index + 1, event.target.value as Entry['basis'])}
            >
              <option value="">Choose…</option>
              {options(BASIS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectField>
            <Field
              name={name('value')}
              label={VALUE[entry.basis].label}
              hint={VALUE[entry.basis].hint}
              defaultValue={startValue(entry.start)}
              inputMode="decimal"
              autoComplete="off"
            />
            {entry.basis === 'percent' ? (
              <SelectField
                name={name('percentOf')}
                label="Percentage of"
                hint="Whether the charges listed above this one are included."
                defaultValue={entry.start?.percentOf ?? ''}
              >
                <option value="">Choose…</option>
                {options(PERCENT_OF_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectField>
            ) : null}
            <CheckboxField
              name={name('visible')}
              label="Customers may see it"
              hint="Tick if this charge may be listed to customers in a price."
              defaultChecked={entry.start?.customerVisible ?? false}
            />
            <div className={styles.actions}>
              <Button {...button('up')} aria-disabled={index === 0 || undefined} onClick={() => move(index, -1)}>
                Move up {which}
              </Button>
              <Button {...button('down')} aria-disabled={index === entries.length - 1 || undefined} onClick={() => move(index, 1)}>
                Move down {which}
              </Button>
              <Button {...button('remove')} onClick={() => remove(index)}>
                Remove {which}
              </Button>
            </div>
          </fieldset>
        );
      })}
      <div className={styles.actions}>
        <Button variant="outline" disabled={!hydrated} onClick={add} data-focus="add">
          Add a charge
        </Button>
      </div>
      {templates && templates.length > 0 ? (
        <div className={styles.roleForm}>
          <div className={styles.field}>
            <label htmlFor="template-choice">Template</label>
            <p id="template-choice-hint" className={styles.hint}>
              Copies a template’s charges to the end of this list. Later changes to the template do not change them.
            </p>
            <select
              id="template-choice"
              className={styles.input}
              aria-describedby="template-choice-hint"
              value={chosen}
              onChange={(event) => setChosen(event.target.value)}
            >
              <option value="">Choose…</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>
          </div>
          <Button variant="outline" disabled={!hydrated} onClick={copy}>
            Add its charges
          </Button>
        </div>
      ) : null}
      {problem ? (
        <p className={styles.error} role="alert">
          {problem}
        </p>
      ) : null}
      {/* Heard by screen readers; a cleared number is also shown, so it is not missed. */}
      <p className={said.includes('cleared') ? styles.hint : 'argiva-visually-hidden'} aria-live="polite">
        {said}
      </p>
    </div>
  );
}
