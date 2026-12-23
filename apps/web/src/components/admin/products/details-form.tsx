'use client';

import { generateCompositionLabel, structureLocked } from '@argiva/domain';
import { Button } from '@argiva/ui';
import { useRef, useState, type FormEvent } from 'react';
import { applyOverrides } from '../../../lib/product-charges';
import { FINISH_LABELS, options, PURITY_OPTIONS } from '../../../lib/pricing-labels';
import { METHOD_LABELS, TRACKING_LABELS } from '../../../lib/product-labels';
import { weightText } from '../../../lib/rupees';
import type { ProductView } from '../../../server/admin/product-reads';
import { AdminForm, CheckboxField, Field, SelectField, TextAreaField } from '../admin-form';
import styles from '../admin.module.css';
import type { CodeState } from '../form-state';
import { ReloadOffer, SaveStatus } from '../pricing/save-status';
import { usePricingForm } from '../pricing/use-pricing-form';
import { useHydrated } from '../use-hydrated';
import type { ProductChoices } from './choices';
import type { FormAction } from './step-form';

const TEXTS = [
  ['description', 'Description', 'What the piece is, in your own words. Needed before publishing.'],
  ['careInstructions', 'Care instructions', 'How to look after it. Needed before publishing.'],
  ['returnEligibility', 'Return eligibility', 'Whether and when it can be returned.'],
  ['dimensions', 'Dimensions', 'Sizes a buyer would want to know, for example the width of a band.'],
] as const;

/** Step 1: what the product is. A new one is saved as a draft. */
export function DetailsForm({
  action,
  suggest,
  choices,
  initial,
  chargesFixed = false,
}: {
  action: FormAction;
  suggest: (categoryId: string) => Promise<CodeState>;
  choices: ProductChoices;
  initial?: ProductView;
  /** This person may not change charges, and the product has changes a new silver or method would drop. */
  chargesFixed?: boolean;
}) {
  const { state, pending, run, target } = usePricingForm(action, initial ? { id: initial.id, version: initial.version } : null);
  const hydrated = useHydrated();
  const codeBox = useRef<HTMLDivElement>(null);
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? '');
  const [method, setMethod] = useState<string>(initial?.method ?? '');
  const [silverId, setSilverId] = useState(initial?.silverCategoryId ?? '');
  const [purity, setPurity] = useState<string>(initial?.purity ?? '');
  const [verified, setVerified] = useState(initial?.purityVerified ?? false);
  const [finish, setFinish] = useState<string>(initial?.finish ?? '');
  const [codeProblem, setCodeProblem] = useState('');

  const locked = initial
    ? structureLocked(initial.state, initial.pieces.length, initial.sizes.some((size) => size.quantity > 0 || size.price !== null))
    : false;
  const silver = choices.silver.find((one) => one.id === silverId);
  const composition =
    method === 'calculator'
      ? silver && generateCompositionLabel(silver)
      : method === 'piece_rate' && purity && finish
        ? generateCompositionLabel({
            purity: purity as (typeof PURITY_OPTIONS)[number][0],
            purityVerified: verified,
            finish: finish as keyof typeof FINISH_LABELS,
          })
        : undefined;
  const charges =
    method === 'calculator' && silver
      ? applyOverrides(silver.lines, silverId === initial?.silverCategoryId ? initial.lineOverrides : [])
      : [];

  async function suggestCode() {
    setCodeProblem('');
    const answer = await suggest(categoryId);
    if (answer.status === 'error') return setCodeProblem(answer.message);
    const box = codeBox.current?.querySelector('input');
    if (box) box.value = answer.code;
  }

  const chosen = (list: { id: string; name: string; retired: boolean }[], ids: string[]) =>
    list.filter((item) => !item.retired || ids.includes(item.id));
  const occasions = chosen(choices.occasions, initial?.occasionIds ?? []);
  const styleChoices = chosen(choices.styles, initial?.styleIds ?? []);

  return (
    <div className={styles.form}>
      <AdminForm state={state} pending={pending} onSubmit={run} submitLabel={initial ? 'Save details' : 'Save and continue'}>
        {state.status === 'error' && state.reload ? <ReloadOffer /> : null}
        {target?.id ? (
          <>
            <input type="hidden" name="id" value={target.id} />
            <input type="hidden" name="expectedVersion" value={target.version} />
          </>
        ) : null}
        <Field name="name" label="Name" hint="What you call this product." defaultValue={initial?.name ?? ''} autoComplete="off" />
        <SelectField
          name="categoryId"
          label="Shop category"
          hint="Where it belongs in the shop, for example rings."
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          <option value="">Choose…</option>
          {choices.categories
            .filter((one) => one.active || one.id === initial?.categoryId)
            .map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
        </SelectField>
        <div ref={codeBox} className={styles.field}>
          <Field
            name="code"
            label="Product code"
            hint="A short code of your own: letters, numbers and hyphens. No two products share one."
            defaultValue={initial?.code ?? ''}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
          <div className={styles.actions}>
            <Button variant="outline" disabled={!hydrated} onClick={() => void suggestCode()}>
              Suggest a code
            </Button>
          </div>
          {codeProblem ? (
            <p className={styles.error} role="alert">
              {codeProblem}
            </p>
          ) : null}
        </div>

        <h2>How it is counted and priced</h2>
        {locked ? (
          <>
            <p>
              Counted {TRACKING_LABELS[initial!.tracking].toLowerCase()}, priced by {METHOD_LABELS[initial!.method].toLowerCase()}. These
              cannot be changed now that the product has pieces, stock or prices.
            </p>
            <input type="hidden" name="tracking" value={initial!.tracking} />
            <input type="hidden" name="method" value={initial!.method} />
          </>
        ) : (
          <>
            <SelectField
              name="tracking"
              label="How you keep count"
              hint="By piece: each piece has its own weight, code and price. By count: each size has one price and a quantity."
              defaultValue={initial?.tracking ?? ''}
            >
              <option value="">Choose…</option>
              {options(TRACKING_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectField>
            {chargesFixed ? (
              <input type="hidden" name="method" value={method} />
            ) : (
              <SelectField
                name="method"
                label="How the price is set"
                hint="Piece rate: you type each price. Calculator: a price is suggested from weight, silver rate and charges."
                value={method}
                onChange={(event) => setMethod(event.target.value)}
              >
                <option value="">Choose…</option>
                {options(METHOD_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectField>
            )}
          </>
        )}

        <h2>Silver</h2>
        {method === '' ? <p className={styles.hint}>Choose how the price is set first.</p> : null}
        {chargesFixed ? (
          <>
            <input type="hidden" name="silverCategoryId" value={silverId} />
            <p>
              Silver category: {silver?.name ?? 'not known'}. Only the Owner or a Manager can change the silver category or the way the price
              is set, because this product has charge changes.
            </p>
          </>
        ) : method === 'calculator' ? (
          <SelectField
            name="silverCategoryId"
            label="Silver category"
            hint={
              initial
                ? 'It gives the rate, purity, finish and charges. Choosing another removes this product’s charge changes.'
                : 'It gives the rate, purity, finish and charges. They are set on the Categories screen.'
            }
            value={silverId}
            onChange={(event) => setSilverId(event.target.value)}
          >
            <option value="">Choose…</option>
            {choices.silver
              .filter((one) => one.active || one.id === initial?.silverCategoryId)
              .map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
          </SelectField>
        ) : null}
        {method === 'piece_rate' ? (
          <>
            <SelectField name="purity" label="Purity" hint="How much of the metal is silver." value={purity} onChange={(event) => setPurity(event.target.value)}>
              <option value="">Choose…</option>
              {PURITY_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectField>
            <div onChange={(event: FormEvent<HTMLDivElement>) => setVerified((event.target as HTMLInputElement).checked)}>
              <CheckboxField
                name="purityVerified"
                label="Purity checked"
                hint="Tick only if this purity has been tested and you have proof."
                defaultChecked={verified}
              />
            </div>
            <SelectField name="finish" label="Finish" hint="How the surface of the silver is finished." value={finish} onChange={(event) => setFinish(event.target.value)}>
              <option value="">Choose…</option>
              {options(FINISH_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectField>
          </>
        ) : null}
        {composition ? (
          <p data-testid="composition">
            Label customers will see: <strong>{composition}</strong>. It is written for you from the silver details.
          </p>
        ) : null}

        <h2>Sizes and extras</h2>
        <SelectField
          name="sizeListId"
          label="Size list"
          hint="Which set of sizes it comes in. Size lists are made on the Size lists and tags screen. You tick the sizes in the next step."
          defaultValue={initial?.sizeListId ?? ''}
        >
          <option value="">One size</option>
          {choices.sizeLists.map((list) => (
            <option key={list.id} value={list.id}>
              {list.name}
            </option>
          ))}
        </SelectField>
        <CheckboxField name="soldAsPair" label="Sold as a pair" hint="Tick for anklets and other things sold two at a time." defaultChecked={initial?.soldAsPair ?? false} />
        <fieldset className={styles.line}>
          <legend>Occasions</legend>
          {occasions.length === 0 ? <p>None yet. Add them on the Size lists and tags screen.</p> : null}
          {occasions.map((item) => (
            <CheckboxField
              key={item.id}
              name={`occasion-${item.id}`}
              label={item.name}
              hint="Tick if it suits this occasion."
              defaultChecked={initial?.occasionIds.includes(item.id) ?? false}
            />
          ))}
        </fieldset>
        <fieldset className={styles.line}>
          <legend>Styles</legend>
          {styleChoices.length === 0 ? <p>None yet. Add them on the Size lists and tags screen.</p> : null}
          {styleChoices.map((item) => (
            <CheckboxField
              key={item.id}
              name={`style-${item.id}`}
              label={item.name}
              hint="Tick if it is of this style."
              defaultChecked={initial?.styleIds.includes(item.id) ?? false}
            />
          ))}
        </fieldset>

        <h2>Description and care</h2>
        {TEXTS.map(([name, label, hint]) => (
          <TextAreaField key={name} name={name} label={label} hint={hint} defaultValue={initial?.[name] ?? ''} />
        ))}

        <h2>Packing and search</h2>
        <Field
          name="shippingWeight"
          label="Shipping weight (grams)"
          hint="The weight of the packed parcel, with a dot for decimals. Optional."
          defaultValue={initial?.shippingWeightCentigrams != null ? weightText(initial.shippingWeightCentigrams) : ''}
          inputMode="decimal"
          autoComplete="off"
        />
        <TextAreaField name="packageNote" label="Package note" hint="A note for whoever packs it. Customers do not see it." defaultValue={initial?.packageNote ?? ''} rows={2} />
        <Field name="searchTitle" label="Search title" hint="The title search engines may show. Optional." defaultValue={initial?.searchTitle ?? ''} autoComplete="off" />
        <TextAreaField name="searchDescription" label="Search description" hint="The short text search engines may show. Optional." defaultValue={initial?.searchDescription ?? ''} rows={2} />
        <Field
          name="lowStockLimit"
          label="Low-stock limit"
          hint="Warn when this many or fewer are left. Leave empty to use the overall limit from the Size lists and tags screen."
          defaultValue={initial?.lowStockLimit ?? ''}
          inputMode="numeric"
          autoComplete="off"
        />

        <h2>What customers will see</h2>
        <p className={styles.hint}>Once the product is published, the shop shows the weight if you choose it. The per-pair note and the charge lines are recorded and will show later.</p>
        <CheckboxField name="showWeight" label="Show the weight" hint="Besides the price, show how much it weighs." defaultChecked={initial?.shownFields.weight ?? false} />
        <CheckboxField name="perPair" label="Say the price is per pair" hint="For things sold two at a time." defaultChecked={initial?.shownFields.perPair ?? false} />
        {charges.map((line) => (
          <CheckboxField
            key={line.id}
            name={`shown-${line.id}`}
            label={`Show “${line.name}”`}
            hint="List this charge in the price breakdown."
            defaultChecked={initial?.shownFields.breakdownLineIds.includes(line.id) ?? false}
          />
        ))}
      </AdminForm>
      <SaveStatus state={state} pending={pending} />
    </div>
  );
}
