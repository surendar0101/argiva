/**
 * Quick add in practice: a new draft with its sizes, stock and prices, all or nothing, as
 * server/admin/quick-add.ts makes it, and the three things its sheet asks first.
 */
import { can, canonical } from '@argiva/domain';
import { refuse, type PricingResult } from '../../../../lib/refusal-messages';
import { readParts } from '../../../../lib/quick-add-parts';
import type { QuickAddDesk } from '../../../../modules/products/quick-add/desk';
import type { QuickAdded, QuickAddInput } from '../../../../server/admin/quick-add';
import { saveProduct, suggestCode } from './catalog-actions';
import { answered, once, PRACTICE_ENDED, refusalOf, transact, type PracticeHost } from './practice-host';
import { savePrice } from './price-actions';
import { pricesOf } from './publish-actions';
import { saveSizes, setQuantity } from './stock-actions';
import type { Outcome, PracticeProducts } from './types';

type Result = PricingResult<QuickAdded>;

function make(host: PracticeHost, state: PracticeProducts, input: QuickAddInput, parts: Extract<ReturnType<typeof readParts>, { ok: true }>) {
  const { sizes, prices } = parts;
  const nothing = (answer: Result) => ({ state, answer });
  const refused = (message: string) => nothing(refusalOf(message));
  if (prices.length && !can(host.role, 'products.price')) return nothing(refuse('forbidden'));
  if (sizes.some((size) => size.quantity > 0) && !can(host.role, 'stock.edit')) return nothing(refuse('forbidden'));
  let code = input.details.code;
  if (typeof code === 'string' && !code.trim()) {
    const free = suggestCode(state, input.details.categoryId);
    if (!free) return nothing(refuse('invalid_category'));
    code = free;
  }
  const created = saveProduct(state, host.role, { ...input.details, code });
  if (!created.ok) return refused(created.message);
  const id = created.id!;
  let next = created.state;
  const sizeId = (sizeValueId: string | null) =>
    next.products.find((one) => one.id === id)!.sizes.find((size) => size.sizeValueId === sizeValueId)!.id;
  const steps: (() => Outcome)[] = sizes.length
    ? [
        () => saveSizes(next, host.role, { productId: id, sizes: sizes.map(({ sizeValueId, weightCentigrams }) => ({ sizeValueId, weightCentigrams })) }),
        ...sizes
          .filter((size) => size.quantity)
          .map((size) => () => setQuantity(next, host.role, { sizeId: sizeId(size.sizeValueId), quantity: size.quantity })),
        ...prices.map(
          (price) => () => savePrice(next, host.role, { target: { type: 'size', id: sizeId(price.sizeValueId) }, typedPricePaise: price.paise }),
        ),
      ]
    : [];
  for (const step of steps) {
    const outcome = step();
    if (!outcome.ok) return refused(outcome.message);
    next = outcome.state;
  }
  const product = next.products.find((one) => one.id === id)!;
  // As on the server: made at 1, and saving its sizes is one more.
  product.version = sizes.length ? 2 : 1;
  next.revision = state.revision + 1;
  const answer: Result = { ok: true, id, version: product.version, code: product.code, prices: pricesOf(product) };
  return { state: next, answer };
}

function create(host: PracticeHost, input: QuickAddInput): Result {
  if (!can(host.role, 'products.edit')) return refuse('forbidden');
  if (!input.token || !input.details) return refuse('invalid_details');
  const parts = readParts(input);
  if (!parts.ok) return parts;
  const content = canonical({ details: input.details, sizes: parts.sizes, prices: parts.prices });
  return once<Result>(
    host,
    input.token,
    `quick_add:${content}`,
    () => transact(host, (state) => make(host, state, input, parts)) ?? refusalOf(PRACTICE_ENDED),
    (answer) => answer.ok,
    () => refuse('invalid_details'),
  );
}

export function practiceQuickAdd(host: PracticeHost): QuickAddDesk['quickAdd'] {
  const may = () => can(host.role, 'products.edit');
  return {
    create: (input) =>
      answered<Result>(
        host,
        (message) => refuse(message === PRACTICE_ENDED ? 'signed_out' : 'unavailable', message),
        () => create(host, input),
      ),
    careFrom: (categoryId) =>
      answered(host, () => null, () => {
        if (!may()) return null;
        // The newest of the category that has care instructions and is not archived; later ones were added later.
        const last = host
          .read()!
          .products.filter((one) => one.categoryId === categoryId && one.state !== 'archived' && one.careInstructions)
          .reduce<{ care: string; from: string; at: string } | null>(
            (found, one) => (found && found.at > one.createdAt ? found : { care: one.careInstructions!, from: one.name, at: one.createdAt }),
            null,
          );
        return last && { care: last.care, from: last.from };
      }),
    codeTaken: (code) =>
      answered(host, () => false, () => {
        const wanted = code.trim().toUpperCase();
        return may() && !!wanted && host.read()!.products.some((one) => one.code.toUpperCase() === wanted);
      }),
    nextCode: (categoryId) =>
      answered<string | null>(host, () => null, () => (may() ? suggestCode(host.read()!, categoryId) : null)),
  };
}
