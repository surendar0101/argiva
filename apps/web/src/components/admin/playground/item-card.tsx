'use client';

import type { PriceResult } from '@argiva/pricing';
import { Button } from '@argiva/ui';
import { formatPercent, formatRupees, rupeesText, weightText } from '../../../lib/rupees';
import { Field, SelectField } from '../admin-form';
import styles from '../admin.module.css';
import { explainChange, finalOf, plainProblem } from './explain-change';
import playground from './playground.module.css';
import { PracticeForm } from './practice-form';
import { readPracticeItem, type ItemBoxes } from './practice-readers';
import type { PracticeData, PracticeItem, PracticeRow } from './practice-store';

export const priceText = (result: PriceResult) => (result.ok ? formatRupees(result.finalPaise) : 'No price');

/**
 * What saving the typed price would change: it is new, or the same price now comes to another
 * amount, which only GST and rounding can cause.
 */
function ownPriceNotice(row: PracticeRow, calculated: number | null): string {
  const { before, after } = row.inputs;
  if (before.typedPricePaise !== after.typedPricePaise) {
    const suggestion = calculated !== null && row.handSet ? ` The calculated price is ${formatRupees(calculated)}.` : '';
    return `Your own price is not saved yet.${suggestion}`;
  }
  const own = `Your own price ${formatRupees(after.typedPricePaise!)}`;
  const [saved, next] = [formatRupees(finalOf(row.before)!), formatRupees(finalOf(row.after)!)];
  if (!before.gst.enabled) return `${own} is saved without GST. Saving again makes it ${next}.`;
  const withGst = `${own} is saved as ${saved} with GST. Saving again`;
  if (!after.gst.enabled) return `${withGst} without GST makes it ${next}.`;
  const changes = [
    before.gst.rateBasisPoints !== after.gst.rateBasisPoints ? 'GST rate' : '',
    before.rounding.stepPaise !== after.rounding.stepPaise || before.rounding.mode !== after.rounding.mode ? 'rounding' : '',
  ].filter(Boolean);
  return `${withGst}, with the new ${changes.join(' and ')}, makes it ${next}.`;
}

const signed = (paise: number) => (paise < 0 ? `−${formatRupees(-paise)}` : `+${formatRupees(paise)}`);

/** Every step of a price, in the pricing module's own amounts. */
function Breakdown({ name, row }: { name: string; row: PracticeRow }) {
  const result = row.after;
  if (!result.ok) return <p className={styles.hint}>{plainProblem(result)}</p>;
  const input = row.inputs.after;
  const steps: string[] = [];
  if (input.method === 'calculator') {
    steps.push(
      `Silver: ${formatRupees(result.silverValuePaise!)} (${weightText(input.weightCentigrams!)} g × ${formatRupees(input.ratePaisePerGram!)} per gram)`,
      ...result.lines.map((line) => `${line.name}: ${formatRupees(line.amountPaise)} (${line.explanation})`),
      `Total before rounding: ${formatRupees(result.subtotalPaise!)}`,
      `Calculated price after rounding: ${formatRupees(result.suggestedPaise!)}`,
    );
    if (result.handSet) steps.push(`Your own price, used instead: ${formatRupees(result.chosenPaise)}`);
  } else {
    steps.push(`Your price: ${formatRupees(result.chosenPaise)}. The silver rate and charges do not apply.`);
  }
  if (input.gst.enabled) {
    steps.push(`GST ${formatRupees(result.gstPaise)} (${formatPercent(input.gst.rateBasisPoints)} of ${formatRupees(result.chosenPaise)})`);
    if (result.roundOffPaise !== 0) steps.push(`Rounding after GST: ${signed(result.roundOffPaise)}`);
  }
  steps.push(`Price: ${formatRupees(result.finalPaise)}`);
  return (
    <details className={playground.details}>
      <summary>How the new price is worked out</summary>
      <ol className={styles.charges} aria-label={`How ${name} is worked out`}>
        {steps.map((step, index) => (
          <li key={index}>{step}</li>
        ))}
      </ol>
    </details>
  );
}

/** A practice piece: what can be changed about it, and its price before and after. */
export function ItemCard({
  item,
  row,
  categories,
  held,
  onChange,
  onSaveOwnPrice,
  onValidity,
}: {
  item: PracticeItem;
  row: PracticeRow;
  categories: PracticeData['categories'];
  /** A box somewhere cannot be read yet. */
  held: boolean;
  onChange: (boxes: ItemBoxes) => void;
  onSaveOwnPrice: () => void;
  onValidity: (name: string, valid: boolean) => void;
}) {
  const calculator = item.method === 'calculator';
  const heading = `heading-${item.id}`;
  // A calculator item's own price is saved by hand; a piece rate price goes through the publish list.
  const unsavedOwnPrice =
    calculator &&
    item.typedPricePaise !== undefined &&
    row.after.ok &&
    (item.saved.typedPricePaise !== item.typedPricePaise || finalOf(row.before) !== finalOf(row.after));
  const calculated = finalOf(row.proposed);
  return (
    <section className={styles.card} aria-labelledby={heading}>
      <h3 id={heading}>{item.name}</h3>
      <p className={styles.hint}>
        {calculator
          ? 'Made-up sample, priced by calculator: weight, silver rate and charges.'
          : 'Made-up sample, piece rate: you type its price.'}
      </p>
      <PracticeForm
        name={item.id}
        label={`Details of ${item.name}`}
        read={(data) => readPracticeItem(data, calculator)}
        onRead={onChange}
        onValidity={onValidity}
      >
        <Field name="name" label="Piece name" hint="What this practice piece is called." defaultValue={item.name} autoComplete="off" />
        {item.method === 'calculator' ? (
          <>
            <SelectField name="category" label="Silver category" hint="Whose rate and charges price this piece." defaultValue={item.categoryId}>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </SelectField>
            <Field
              name="weight"
              label="Weight (grams)"
              hint="For example 24.1."
              defaultValue={item.weightCentigrams === undefined ? '' : weightText(item.weightCentigrams)}
              inputMode="decimal"
              autoComplete="off"
            />
          </>
        ) : null}
        <Field
          name="price"
          label={calculator ? 'Your own price (rupees, optional)' : 'Price (rupees)'}
          hint={
            calculator
              ? 'Replaces the calculated price. Leave empty to use the calculated one.'
              : 'The price you set for this piece, before GST.'
          }
          defaultValue={item.typedPricePaise === undefined ? '' : rupeesText(item.typedPricePaise)}
          inputMode="decimal"
          autoComplete="off"
        />
      </PracticeForm>
      <dl className={playground.prices}>
        <div>
          <dt>Saved price</dt>
          <dd data-testid="saved-price">{priceText(row.before)}</dd>
        </div>
        <div>
          <dt>With your changes</dt>
          <dd data-testid="new-price">{priceText(row.after)}</dd>
        </div>
      </dl>
      <p className={playground.why}>{explainChange(row)}</p>
      {unsavedOwnPrice ? (
        <div className={styles.notice} data-testid="own-price-notice">
          <p>{ownPriceNotice(row, calculated)}</p>
          <Button variant="outline" disabled={held} onClick={onSaveOwnPrice}>
            Save my own price (practice)
          </Button>
        </div>
      ) : null}
      <Breakdown name={item.name} row={row} />
    </section>
  );
}
