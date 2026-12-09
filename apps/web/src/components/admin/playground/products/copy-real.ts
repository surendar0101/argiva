/**
 * A copy of a real product, to practise on. It takes what the screen already read (the product and the
 * choices) and sends nothing back. Everything gets new ids, so neither can reach the other. Prices
 * waiting for the Owner, and who asked for them, are not copied.
 */
import { codeInitials, freeProductCode, nextPieceCode } from '@argiva/domain';
import type { ProductView } from '../../../../server/admin/product-reads';
import type { ProductChoices } from '../../products/choices';
import { parseDraft } from '../../../../lib/product-schema';
import { MAX_NAME_LENGTH } from '../../../../lib/pricing-limits';
import { change, isNameTaken, newId, stop } from './change';
import type { Outcome, PracticeProducts, TryAs } from './types';

const NOT_COPIED = 'This product could not be copied into practice.';

function freeName(list: readonly { id: string; name: string }[], name: string): string {
  let next = name;
  for (let number = 2; isNameTaken(list, next); number += 1) {
    const ending = ` (copy ${number})`;
    next = `${name.slice(0, MAX_NAME_LENGTH - ending.length)}${ending}`;
  }
  return next;
}

/** The practice entry of this name, added if there is none. */
function sameNamed<T extends { id: string; name: string }>(list: T[], name: string, add: (id: string) => T): string {
  const found = list.find((one) => one.name.toLowerCase() === name.toLowerCase());
  if (found) return found.id;
  const id = newId();
  list.push(add(id));
  return id;
}

function copyChoices(state: PracticeProducts, view: ProductView, choices: ProductChoices) {
  const category = choices.categories.find((one) => one.id === view.categoryId) ?? stop('not_found', NOT_COPIED);
  const categoryId = sameNamed(state.categories, category.name, (id) => ({ id, name: category.name, active: category.active }));

  let silverCategoryId: string | null = null;
  if (view.silverCategoryId) {
    const silver = choices.silver.find((one) => one.id === view.silverCategoryId) ?? stop('not_found', NOT_COPIED);
    silverCategoryId = newId();
    const { name, ratePaisePerGram, purity, purityVerified, finish, lines, active } = silver;
    state.silver.push({
      id: silverCategoryId,
      name: freeName(state.silver, name),
      ratePaisePerGram,
      purity,
      purityVerified,
      finish,
      lines: structuredClone(lines),
      active,
    });
  }

  let sizeListId: string | null = null;
  const valueIds = new Map<string, string>();
  if (view.sizeListId) {
    const list = choices.sizeLists.find((one) => one.id === view.sizeListId) ?? stop('not_found', NOT_COPIED);
    sizeListId = newId();
    const values = list.values.map((value) => {
      const id = newId();
      valueIds.set(value.id, id);
      return { id, label: value.label, retired: value.retired };
    });
    state.sizeLists.push({ id: sizeListId, name: freeName(state.sizeLists, list.name), values });
  }

  const tags = (from: ProductChoices['occasions'], to: PracticeProducts['occasions'], chosen: string[]) =>
    from
      .filter((tag) => chosen.includes(tag.id))
      .map((tag) => sameNamed(to, tag.name, (id) => ({ id, name: tag.name, retired: tag.retired })));

  return {
    categoryId,
    categoryName: category.name,
    silverCategoryId,
    sizeListId,
    valueIds,
    occasionIds: tags(choices.occasions, state.occasions, view.occasionIds),
    styleIds: tags(choices.styles, state.styles, view.styleIds),
  };
}

export function copyRealProduct(
  state: PracticeProducts,
  tryAs: TryAs,
  view: ProductView,
  choices: ProductChoices,
): Outcome {
  return change(state, tryAs, 'products.view', (next) => {
    const { categoryName, valueIds, ...references } = copyChoices(next, view, choices);
    const codes = next.products.map((one) => one.code);
    const code = codes.includes(view.code) ? freeProductCode(codeInitials(categoryName), codes) : view.code;
    const parsed = parseDraft({ ...view, ...references, code });
    if (!parsed.ok) stop('invalid_details', `${NOT_COPIED} ${parsed.message}`);

    const sizeIds = new Map(view.sizes.map((size) => [size.id, newId()]));
    const taken = new Set(next.products.flatMap((one) => one.pieces.map((piece) => piece.code)));
    // Numbering goes on after the highest the real product has used.
    let nextPieceNumber = view.pieces.reduce((highest, piece) => {
      const number = Number(piece.code.slice(piece.code.lastIndexOf('-') + 1));
      return Number.isSafeInteger(number) ? Math.max(highest, number + 1) : highest;
    }, 1);
    const pieces = view.pieces.map((piece) => {
      let pieceCode = piece.code;
      if (taken.has(pieceCode)) {
        const free = nextPieceCode(code, nextPieceNumber, taken);
        pieceCode = free.code;
        nextPieceNumber = free.next;
      }
      taken.add(pieceCode);
      return {
        id: newId(),
        sizeId: sizeIds.get(piece.sizeId)!,
        code: pieceCode,
        weightCentigrams: piece.weightCentigrams,
        state: piece.state,
        lineOverrides: structuredClone(piece.lineOverrides),
        price: structuredClone(piece.price),
        priceVersion: 0,
      };
    });

    const id = newId();
    const now = new Date().toISOString();
    next.products.push({
      ...parsed.details,
      id,
      // Real photos are never copied, and a published product needs one, so it comes in as a draft.
      state: view.state === 'published' ? 'draft' : view.state,
      nextPieceNumber,
      createdAt: now,
      updatedAt: now,
      sizes: view.sizes.map((size) => ({
        id: sizeIds.get(size.id)!,
        sizeValueId: size.sizeValueId === null ? null : (valueIds.get(size.sizeValueId) ?? stop('not_found', NOT_COPIED)),
        quantity: size.quantity,
        weightCentigrams: size.weightCentigrams,
        price: structuredClone(size.price),
        priceVersion: 0,
      })),
      pieces,
      photos: [],
    });
    return { id };
  });
}
