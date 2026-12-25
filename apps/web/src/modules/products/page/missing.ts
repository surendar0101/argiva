/** From a missing item to the field that fills it (spec 2.8). No history step, as in jump-strip.tsx. */
import type { PublishItem } from '@argiva/domain';
import type { FieldName } from '../saves/engine';
import { sectionId } from './section';
import { fieldId } from './words';

/** The fields publishing needs, which are also what a save can make stale in the missing list. */
export const FIELD_OF: [PublishItem, FieldName][] = [
  ['name', 'name'],
  ['code', 'code'],
  ['category', 'categoryId'],
  ['silver', 'silver'],
  ['description', 'description'],
  ['care', 'careInstructions'],
];

const FLASH_MS = 600;
/** The "?" beside a label is not a field. */
const CONTROL = 'input:not([disabled]), select, textarea, a[href], button:not([aria-haspopup])';
const within = (name: 'photos' | 'price' | 'sizes', selector: string) =>
  document.getElementById(sectionId(name))?.querySelector<HTMLElement>(selector) ?? null;

/** The id an item's link points at, which also serves without the focusing below. */
export const targetId = (item: PublishItem): string => {
  const field = FIELD_OF.find(([one]) => one === item)?.[1];
  return field ? fieldId(field) : sectionId(item === 'photo' ? 'photos' : 'price');
};

function target(item: PublishItem): HTMLElement | null {
  if (item === 'photo') return within('photos', CONTROL) ?? document.getElementById(`${sectionId('photos')}-title`);
  if (item === 'priced_stock') {
    // A counted size is priced in the size table, a piece in the Price section; with nothing to price
    // yet, the way there is through the sizes.
    return document.querySelector<HTMLElement>('[id^="price-input-"]:not([disabled])') ?? within('sizes', 'input:not([disabled]), select') ?? within('sizes', CONTROL);
  }
  return document.getElementById(targetId(item));
}

export function jumpTo(item: PublishItem) {
  const control = target(item);
  if (!control) return;
  for (let box = control.closest('details'); box; box = box.parentElement?.closest('details') ?? null) box.setAttribute('open', '');
  control.scrollIntoView?.({ block: 'center' });
  control.focus({ preventScroll: true });
  const section = control.closest('section');
  if (!section) return;
  section.setAttribute('data-flash', '');
  window.setTimeout(() => section.removeAttribute('data-flash'), FLASH_MS);
}
