/** Basics: what a product needs before it can be published, apart from photos and a price. */
import type { FinishType, PurityGrade } from '@argiva/db';
import type { ProductChoices } from '../../../components/admin/products/choices';
import { FINISH_LABELS, PURITY_OPTIONS } from '../../../lib/pricing-labels';
import { MAX_NAME_LENGTH, MAX_PRODUCT_CODE_LENGTH, MAX_PRODUCT_TEXT_LENGTH } from '../../../lib/pricing-limits';
import { useField } from '../saves/use-field';
import { controlProps, FieldBox, ReadOnly, TextField } from './field';
import type { PageProduct } from './page-product';
import styles from './page.module.css';
import { Section, Why } from './section';
import { BASICS, silverWords } from './words';

const FINISHES = Object.keys(FINISH_LABELS) as FinishType[];
const NO_CHOICES = 'The choices could not be loaded. Reload the page to change this.';

function Category({ product, choices }: { product: PageProduct; choices: ProductChoices | null }) {
  const field = useField('categoryId');
  const value = (field.value as string | null) ?? '';
  const list = (choices?.categories ?? []).filter((one) => one.active || one.id === product.categoryId || one.id === value);
  return (
    <FieldBox name="categoryId" field={field} choices={choices}>
      <select
        {...controlProps('categoryId', field)}
        disabled={field.readOnly || !choices}
        className={styles.input}
        value={value}
        onChange={(event) => field.set(event.target.value, { now: true })}
      >
        {list.map((one) => (
          <option key={one.id} value={one.id}>
            {one.name}
          </option>
        ))}
      </select>
      {choices ? null : <p className={styles.hint}>{NO_CHOICES}</p>}
    </FieldBox>
  );
}

type Silver = { silverCategoryId?: string | null; purity?: PurityGrade | null; finish?: FinishType | null } | null;

/** One picker, saved as one value: the shop's silver type, or purity and finish together. */
function SilverPicker({ product, choices }: { product: PageProduct; choices: ProductChoices | null }) {
  const field = useField('silver');
  const silver = field.value as Silver;
  const calculator = product.method === 'calculator';
  const chosen = calculator
    ? (silver?.silverCategoryId ?? '')
    : silver?.purity && silver.finish
      ? `${silver.purity}|${silver.finish}`
      : '';
  const fixed = calculator && product.chargesFixed;
  const options = calculator
    ? (choices?.silver ?? [])
        .filter((one) => one.active || one.id === product.silverCategoryId || one.id === chosen)
        .map((one) => [one.id, `${one.name}: ${silverWords(one.purity, one.finish)}`] as const)
    : PURITY_OPTIONS.flatMap(([purity]) => FINISHES.map((finish) => [`${purity}|${finish}`, silverWords(purity, finish)] as const));
  return (
    <FieldBox
      name="silver"
      field={field}
      choices={choices}
      help={<Why about="Silver">What the product is made of. Customers see it in the shop, so it must be right.</Why>}
    >
      <select
        {...controlProps('silver', field)}
        disabled={field.readOnly || fixed || (calculator && !choices)}
        className={styles.input}
        value={chosen}
        onChange={(event) => {
          const [purity, finish] = event.target.value.split('|');
          field.set(calculator ? { silverCategoryId: event.target.value } : { purity, finish }, { now: true });
        }}
      >
        {chosen ? null : (
          <option value="" disabled>
            Choose silver
          </option>
        )}
        {options.map(([value, words]) => (
          <option key={value} value={value}>
            {words}
          </option>
        ))}
      </select>
      {calculator && !choices ? <p className={styles.hint}>{NO_CHOICES}</p> : null}
      {fixed ? (
        <p className={styles.hint}>Only the Owner or a Manager can change this, because the product has its own charges.</p>
      ) : calculator && product.lineOverrides.length ? (
        <p className={styles.hint}>Choosing another silver type removes this product’s own charges.</p>
      ) : null}
    </FieldBox>
  );
}

export function Basics({ product, choices, lock }: { product: PageProduct; choices: ProductChoices | null; lock: string | null }) {
  return (
    <Section name="basics" title="Basics" fields={BASICS}>
      {lock ? (
        <>
          <p className={styles.lock}>
            <strong>Locked.</strong> {lock}
          </p>
          <dl className={styles.facts}>
            {BASICS.map((name) => (
              <ReadOnly key={name} name={name} choices={choices} />
            ))}
          </dl>
        </>
      ) : (
        <>
          <TextField name="name" choices={choices} maxLength={MAX_NAME_LENGTH} />
          <Category product={product} choices={choices} />
          <TextField
            name="code"
            choices={choices}
            maxLength={MAX_PRODUCT_CODE_LENGTH}
            mono
            help={<Why about="Code">A short code of your own, with letters, numbers and hyphens. No two products share one.</Why>}
          />
          <SilverPicker product={product} choices={choices} />
          <TextField name="description" choices={choices} area maxLength={MAX_PRODUCT_TEXT_LENGTH} />
          <TextField name="careInstructions" choices={choices} area maxLength={MAX_PRODUCT_TEXT_LENGTH} />
        </>
      )}
    </Section>
  );
}
