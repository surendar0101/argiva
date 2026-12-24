/**
 * What was typed and can no longer be saved here, as the product has moved on: listed, so that it can
 * be read and discarded. Without this it would keep the page from being left, and never say why.
 */
import { can } from '@argiva/domain';
import { useEffect } from 'react';
import type { ProductChoices } from '../../../components/admin/products/choices';
import type { ProductDesk } from '../desk';
import { useDrafts, type Draft } from './drafts';
import { altKey } from './photo-changes';
import type { PageProduct } from './page-product';
import styles from './page.module.css';
import { weightLocked, type TypedWeight } from './piece-table';
import { targetsOf } from './price';
import { cannotBeSent, tableRows, type RowDraft } from './rows';

interface Left {
  key: string;
  what: string;
  typed: string;
}

/** The draft's name and words, or null while its own section can still save it. */
function leftOver(key: string, draft: Draft, desk: ProductDesk, product: PageProduct, choices: ProductChoices | null, editable: boolean): Left | null {
  const [kind, id] = key.split(':');
  // The Photos section lists its own.
  if (kind === 'photo') return null;
  const archived = product.state === 'archived';
  const stock = !archived && can(desk.role, 'stock.edit');
  if (kind === 'size') {
    const row = tableRows(product, choices).find((one) => one.key === id);
    const data = draft.data as RowDraft;
    if (row && !archived && !cannotBeSent(data, row, product, editable)) return null;
    const typed = [
      data.quantity === data.base.quantity ? '' : `how many ${data.quantity}`,
      data.weight === data.base.weight ? '' : `weight ${data.weight}`,
      data.price === data.base.price ? '' : `price ${data.price}`,
    ];
    return { key, what: row?.name ?? 'A size no longer listed', typed: typed.filter(Boolean).join(', ') || (data.ticked ? 'ticked' : 'unticked') };
  }
  if (kind === 'add') {
    if (stock && product.tracking === 'piece' && product.sizes.length) return null;
    const data = draft.data as { weights: string; count: string };
    return { key, what: 'New pieces', typed: data.weights.trim() || data.count };
  }
  const piece = product.pieces.find((one) => one.id === id);
  if (kind === 'weight') {
    if (editable && product.tracking === 'piece' && piece && !weightLocked(desk, product, piece)) return null;
    return { key, what: `Weight of ${piece?.code ?? 'a piece'}`, typed: (draft.data as TypedWeight).weight };
  }
  const priceable = !archived && product.tracking === 'piece' && can(desk.role, 'products.price');
  if (priceable && targetsOf(product).some((target) => target.id === id)) return null;
  const size = product.sizes.find((one) => one.id === id);
  return { key, what: `Price of ${piece?.code ?? (size?.label ? `size ${size.label}` : 'an item no longer here')}`, typed: (draft.data as { text: string }).text };
}

export function Leftovers({
  desk,
  product,
  choices,
  editable,
}: {
  desk: ProductDesk;
  product: PageProduct;
  choices: ProductChoices | null;
  editable: boolean;
}) {
  const { drafts, all } = useDrafts();
  const left = [...all].flatMap(([key, draft]) => leftOver(key, draft, desk, product, choices, editable) ?? []);
  // Typed descriptions the Photos section can no longer save: it lists them itself.
  const described = [...all.keys()].filter(
    (key) => key.startsWith(altKey('')) && (!editable || !product.photos.some((photo) => altKey(photo.id) === key)),
  );
  // The leaving sheet offers no Save for these.
  useEffect(() => {
    drafts.stuck.clear();
    for (const { key } of left) drafts.stuck.add(key);
    for (const key of described) drafts.stuck.add(key);
  });
  if (!left.length) return null;
  return (
    <div className={styles.notice} role="group" aria-label="Not saved">
      <p>Not saved. The product has changed, so this can no longer be saved here.</p>
      <ul>
        {left.map(({ key, what, typed }) => (
          <li key={key}>
            <span>
              {what}: {typed}
            </span>{' '}
            <button type="button" className={styles.link} aria-label={`Discard ${what}`} onClick={() => drafts.set(key, null)}>
              Discard
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
