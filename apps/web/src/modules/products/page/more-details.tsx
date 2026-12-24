/** More details: what a product may hold besides what publishing needs. Closed until asked for. */
import { ProductLink, useProductNav } from '../nav';
import { LinkPending } from '../../../components/admin/frame/waiting';
import { useEffect, useState } from 'react';
import type { ShownFields } from '@argiva/db';
import type { ProductChoices } from '../../../components/admin/products/choices';
import { MAX_NAME_LENGTH, MAX_PRODUCT_TEXT_LENGTH } from '../../../lib/pricing-limits';
import { weightText } from '../../../lib/rupees';
import type { ProductDesk } from '../desk';
import type { FieldName } from '../saves/engine';
import { useField, useSaves } from '../saves/use-field';
import { controlProps, FieldBox, FieldState, ReadOnly, TextField, Tick } from './field';
import type { PageProduct } from './page-product';
import styles from './page.module.css';
import { SectionSaved, sectionId, Why } from './section';
import { PriceChoice } from './setup';
import { LABELS } from './words';

export const DETAILS = [
  'purityVerified',
  'soldAsPair',
  'occasionIds',
  'styleIds',
  'returnEligibility',
  'dimensions',
  'shippingWeightCentigrams',
  'packageNote',
  'searchTitle',
  'searchDescription',
  'lowStockLimit',
  'shownFields',
] as const satisfies readonly FieldName[];

interface NumberKind {
  /** Undefined for text that cannot be read. */
  parse: (text: string) => number | null | undefined;
  format: (value: number | null) => string;
  problem: string;
  inputMode: 'decimal' | 'numeric';
}

const GRAMS: NumberKind = {
  parse: (text) => (text === '' ? null : /^\d{1,6}(\.\d{1,2})?$/.test(text) ? Math.round(Number(text) * 100) : undefined),
  format: (value) => (value === null ? '' : weightText(value)),
  problem: 'Use grams, with up to two places after the dot.',
  inputMode: 'decimal',
};

const COUNT: NumberKind = {
  parse: (text) => (text === '' ? null : /^\d{1,6}$/.test(text) ? Number(text) : undefined),
  format: (value) => (value === null ? '' : String(value)),
  problem: 'Use a whole number.',
  inputMode: 'numeric',
};

/** A number typed as text. What cannot be read stays as typed and is not saved. */
function NumberField({ name, kind, choices }: { name: FieldName; kind: NumberKind; choices: ProductChoices | null }) {
  const field = useField(name);
  const value = (field.value as number | null) ?? null;
  const [text, setText] = useState(() => kind.format(value));
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    // Changed from elsewhere, not by the typing here.
    if (kind.parse(text) !== value) setText(kind.format(value));
  }
  const problem = kind.parse(text) === undefined ? kind.problem : undefined;
  const engine = useSaves();
  const unreadable = Boolean(problem);
  // So that the page's status line and the question on leaving count it.
  useEffect(() => {
    engine.unreadable(name, unreadable);
    return () => engine.unreadable(name, false);
  }, [engine, name, unreadable]);
  return (
    <FieldBox name={name} field={field} choices={choices} problem={problem}>
      <input
        {...controlProps(name, field, problem)}
        className={styles.input}
        inputMode={kind.inputMode}
        autoComplete="off"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          const parsed = kind.parse(event.target.value.trim());
          if (parsed !== undefined) field.set(parsed);
        }}
        onBlur={field.blur}
      />
    </FieldBox>
  );
}

function BoxTick({ name, choices }: { name: 'purityVerified' | 'soldAsPair'; choices: ProductChoices | null }) {
  const field = useField(name);
  return (
    <div className={styles.field}>
      <Tick
        label={LABELS[name]}
        checked={field.value === true}
        disabled={field.readOnly}
        onChange={(checked) => field.set(checked, { now: true })}
      />
      <FieldState name={name} field={field} choices={choices} />
    </div>
  );
}

/** Ticked tags that are not among the loaded choices are kept. */
function Tags({ name, choices }: { name: 'occasionIds' | 'styleIds'; choices: ProductChoices | null }) {
  const field = useField(name);
  const chosen = (field.value as string[] | null) ?? [];
  const list = (name === 'occasionIds' ? choices?.occasions : choices?.styles) ?? [];
  const shown = list.filter((item) => !item.retired || chosen.includes(item.id));
  return (
    <fieldset className={styles.group}>
      <legend>{LABELS[name]}</legend>
      {shown.length === 0 ? <p className={styles.hint}>None to choose from.</p> : null}
      {shown.map((item) => (
        <Tick
          key={item.id}
          label={item.name}
          checked={chosen.includes(item.id)}
          disabled={field.readOnly}
          onChange={(checked) =>
            field.set(checked ? [...chosen, item.id] : chosen.filter((id) => id !== item.id), { now: true })
          }
        />
      ))}
      <FieldState name={name} field={field} choices={choices} />
    </fieldset>
  );
}

function Shown({ product, choices }: { product: PageProduct; choices: ProductChoices | null }) {
  const field = useField('shownFields');
  const value = (field.value as ShownFields | null) ?? product.shownFields;
  const silver = choices?.silver.find((one) => one.id === product.silverCategoryId);
  const { added, removed } = product.ownCharges;
  const lines =
    product.method === 'calculator' && silver ? [...silver.lines.filter((line) => !removed.includes(line.id)), ...added] : [];
  const set = (change: Partial<ShownFields>) => field.set({ ...value, ...change }, { now: true });
  return (
    <fieldset className={styles.group}>
      <legend>{LABELS.shownFields}</legend>
      <Tick label="Show the weight" checked={value.weight} disabled={field.readOnly} onChange={(weight) => set({ weight })} />
      <Tick label="Say the price is per pair" checked={value.perPair} disabled={field.readOnly} onChange={(perPair) => set({ perPair })} />
      {lines.map((line) => (
        <Tick
          key={line.id}
          label={`Show “${line.name}”`}
          checked={value.breakdownLineIds.includes(line.id)}
          disabled={field.readOnly}
          onChange={(checked) =>
            set({
              breakdownLineIds: checked
                ? [...value.breakdownLineIds, line.id]
                : value.breakdownLineIds.filter((id) => id !== line.id),
            })
          }
        />
      ))}
      <FieldState name="shownFields" field={field} choices={choices} />
    </fieldset>
  );
}

export function MoreDetails({
  desk,
  product,
  choices,
  lock,
}: {
  desk: ProductDesk;
  product: PageProduct;
  choices: ProductChoices | null;
  lock: string | null;
}) {
  const practice = useProductNav() !== null;
  const id = sectionId('details');
  return (
    <section className={styles.section} id={id} aria-labelledby={`${id}-title`}>
      <details className={styles.more}>
        <summary>
          <h2 id={`${id}-title`} tabIndex={-1}>
            More details
          </h2>
          <SectionSaved name="details" fields={DETAILS} />
        </summary>
        {lock ? (
          <>
            <p className={styles.lock}>
              <strong>Locked.</strong> {lock}
            </p>
            <dl className={styles.facts}>
              {DETAILS.map((name) => (
                <ReadOnly key={name} name={name} choices={choices} />
              ))}
            </dl>
          </>
        ) : (
          <>
            <PriceChoice
              desk={desk}
              product={product}
              choices={choices}
              help={
                <Why about="Price">
                  With “I type the price” you enter each price. With “Work it out from the weight” a price is suggested from the weight, the
                  silver rate and the charges.
                </Why>
              }
            />
            {product.method === 'piece_rate' ? <BoxTick name="purityVerified" choices={choices} /> : null}
            <BoxTick name="soldAsPair" choices={choices} />
            <Tags name="occasionIds" choices={choices} />
            <Tags name="styleIds" choices={choices} />
            <TextField name="returnEligibility" choices={choices} area maxLength={MAX_PRODUCT_TEXT_LENGTH} />
            <TextField name="dimensions" choices={choices} area maxLength={MAX_PRODUCT_TEXT_LENGTH} />
            <NumberField name="shippingWeightCentigrams" kind={GRAMS} choices={choices} />
            <TextField name="packageNote" choices={choices} area maxLength={MAX_PRODUCT_TEXT_LENGTH} />
            <TextField name="searchTitle" choices={choices} maxLength={MAX_NAME_LENGTH} />
            <TextField name="searchDescription" choices={choices} area maxLength={MAX_PRODUCT_TEXT_LENGTH} />
            <NumberField name="lowStockLimit" kind={COUNT} choices={choices} />
            <Shown product={product} choices={choices} />
          </>
        )}
        {product.prices && !practice ? (
          <p className={styles.stepLink}>
            <ProductLink href={`/admin/products/${product.id}/price`} className={styles.button}>
              Offers and charges
              <LinkPending />
            </ProductLink>
          </p>
        ) : null}
      </details>
    </section>
  );
}
