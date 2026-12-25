/**
 * The saves of the product page in practice: one field, the setup questions and the one Save of the
 * size table. Each answers as its server service does (server/admin/product-fields.ts,
 * stock-table.ts and the setup action), and keeps everything through the practice actions, so the
 * rules are theirs.
 */
import { can, canonical, changeMode, mayEditDetails } from '@argiva/domain';
import { keptOverrides } from '../../../../lib/product-charges';
import { asStored, fieldValues, isField, NAMES, readField, same } from '../../../../lib/product-field-values';
import { quantitySchema, typedPriceSchema, weightSchema, type TickedSizes } from '../../../../lib/product-schema';
import { liveProductNeedsMessage, MESSAGES, refuse, type PricingResult } from '../../../../lib/refusal-messages';
import { readRows } from '../../../../lib/stock-table-rows';
import type { ProductDesk, SetupAnswer, SetupChange } from '../../../../modules/products/desk';
import type { FieldAnswer, FieldSave } from '../../../../server/admin/product-fields';
import type { SaveStockTableInput, StockTableRow, StockTableSaved } from '../../../../server/admin/stock-table';
import { saveProduct } from './catalog-actions';
import { bumpVersions } from './change';
import { answered, once, PRACTICE_ENDED, refusalOf, transact, type PracticeHost } from './practice-host';
import { savePrice } from './price-actions';
import { saveSizes, setQuantity } from './stock-actions';
import type { PracticeProduct, PracticeProducts, TryAs } from './types';

const versionOf = (record: { version?: number | undefined }) => record.version ?? 1;

/** One field, with the server's answers: saved, a clash, moved on, or refused. */
function saveField(host: PracticeHost, input: FieldSave): FieldAnswer {
  const refused = (message: string): FieldAnswer => ({ status: 'refused', message });
  if (input.person !== host.userId) return { status: 'other_person' };
  if (!can(host.role, 'products.edit')) return refused(MESSAGES.forbidden);
  const { productId, field, base, value, token, seenVersion } = input;
  if (!isField(field) || value === undefined || base === undefined || !Number.isSafeInteger(seenVersion) || !token) {
    return refused(MESSAGES.invalid_details);
  }
  const action = `field:${productId}:${field}:${canonical(value)}`;
  return once(
    host,
    token,
    action,
    () => transact(host, (state) => fieldSave(host.role, state, input)) ?? refused(PRACTICE_ENDED),
    (answer) => answer.status === 'saved',
    () => refused(MESSAGES.invalid_details),
  );
}

function fieldSave(role: TryAs, state: PracticeProducts, { productId, field, base, value, seenVersion }: FieldSave) {
  const keep = (answer: FieldAnswer, next = state) => ({ state: next, answer });
  const refused = (message: string) => keep({ status: 'refused', message });
  const product = state.products.find((one) => one.id === productId);
  if (!product) return refused(MESSAGES.not_found);
  const version = versionOf(product);
  if (seenVersion > version) return refused(MESSAGES.invalid_details);
  const changedSince = version > seenVersion;
  // Practice keeps no History: a change of state since then is known by its version alone.
  if (product.state === 'archived' || (product.state === 'published' && (product.stateVersion ?? 1) > seenVersion)) {
    return keep({ status: 'moved', state: product.state, by: null, at: null });
  }
  if (!mayEditDetails(role, product.state)) return refused(MESSAGES.forbidden);
  if (product.method === 'calculator' && field === 'purityVerified') return refused(MESSAGES.invalid_details);
  const wanted = asStored(product, field, value);
  if (!wanted.ok) return refused(wanted.message);
  const stored = readField(product, field);
  let next = state;
  let after: PracticeProduct = product;
  if (!same(stored, wanted.value)) {
    const started = asStored(product, field, base);
    if (!same(stored, started.ok ? started.value : base)) {
      // Practice is one person's, so what is kept is theirs, from another tab.
      return keep({ status: 'conflict', theirs: stored, mine: true, by: null, at: null });
    }
    const details = { ...product, ...wanted.patch };
    if (field === 'silver' && product.method === 'calculator') {
      details.lineOverrides = keptOverrides(can(role, 'products.price'), product, details);
    }
    const outcome = saveProduct(state, role, { ...details, id: productId }, liveProductNeedsMessage);
    // The checks can tidy the value back to what is stored: nothing to write.
    if (!outcome.ok && outcome.message !== MESSAGES.nothing_changed) return refused(outcome.message);
    if (outcome.ok) {
      next = outcome.state;
      after = next.products.find((one) => one.id === productId)!;
    }
  }
  const changed = NAMES.filter((name) => name === field || !same(fieldValues(product)[name], fieldValues(after)[name]));
  return keep(
    {
      status: 'saved',
      version: versionOf(after),
      ...(versionOf(after) > version ? { wrote: true } : {}),
      ...(same(product.lineOverrides, after.lineOverrides) ? {} : { reload: true as const }),
      savedAt: new Date().toISOString(),
      stored: Object.fromEntries(changed.map((name) => [name, readField(after, name)])),
      others: [],
      elsewhere: [],
      // What changed meanwhile cannot be named, so the page is to read the product again.
      ...(changedSince ? { unexplained: true as const } : {}),
    },
    next,
  );
}

function saveSetup(role: TryAs, state: PracticeProducts, change: SetupChange) {
  const keep = (answer: SetupAnswer, next = state) => ({ state: next, answer });
  const failed = (message: string) => keep({ status: 'error', message });
  if (!can(role, 'products.edit')) return keep({ status: 'error', reason: 'forbidden', message: MESSAGES.forbidden });
  const { id, expectedVersion, tracking, method, silverCategoryId } = change;
  const product = state.products.find((one) => one.id === id);
  if (!product) return failed(MESSAGES.not_found);
  if (versionOf(product) !== expectedVersion) return failed(MESSAGES.stale);
  const next = {
    method: method ?? product.method,
    silverCategoryId: method === 'calculator' ? silverCategoryId : product.silverCategoryId,
  };
  const silver = state.silver.find((one) => one.id === product.silverCategoryId);
  const outcome = saveProduct(state, role, {
    ...product,
    id,
    tracking: tracking ?? product.tracking,
    method: next.method,
    ...(method === 'calculator' ? { silverCategoryId } : {}),
    lineOverrides: keptOverrides(can(role, 'products.price'), product, next),
    // A piece-rate product says its own silver: that of the category it was priced from.
    ...(method === 'piece_rate'
      ? {
          purity: silver?.purity ?? product.purity,
          finish: silver?.finish ?? product.finish,
          purityVerified: silver?.purityVerified ?? product.purityVerified,
        }
      : {}),
  });
  if (!outcome.ok) return failed(outcome.message);
  return keep({ status: 'saved', version: versionOf(outcome.state.products.find((one) => one.id === id)!) }, outcome.state);
}

type RowDone = { state: PracticeProducts; message: string | null };

/** A row's tick, weight and quantity, as `saveRowStock` does it. */
function rowStock(state: PracticeProducts, role: TryAs, productId: string, row: StockTableRow) {
  const { sizeValueId, ticked, price } = row;
  const stopped = (message: string) => ({ ok: false as const, message });
  const product = state.products.find((one) => one.id === productId)!;
  const current = product.sizes.find((size) => size.sizeValueId === sizeValueId);
  if ((current ? versionOf(current) : null) !== row.expectedVersion) return stopped(MESSAGES.stale);
  if (!ticked && price) return stopped('Tick the size to give it a price.');
  const nothing = { ok: true as const, state, changed: false, cleared: false, sizeId: undefined, priceVersionSeen: null };
  if (!ticked && !current) return nothing;

  let weight: number | null = null;
  if (ticked) {
    if (!quantitySchema.safeParse(row.quantity).success) return stopped(MESSAGES.invalid_quantity);
    if (row.weightCentigrams !== null && !weightSchema.safeParse(row.weightCentigrams).success) return stopped(MESSAGES.invalid_item_weight);
    weight = row.weightCentigrams;
  }
  // A new weight or an untick takes the price with it, so it must be one the person saw.
  const reweighed = current !== undefined && weight !== current.weightCentigrams;
  if (current && (!ticked || reweighed)) {
    const seen = [row.seenPriceVersion, price?.expectedVersion].filter((version) => version !== undefined);
    const needed = ticked ? product.method === 'calculator' : current.price !== null;
    if (seen.some((version) => version !== current.priceVersion) || (!seen.length && needed)) return stopped(MESSAGES.stale);
  }
  let next = state;
  const ticks = ticked ? !current || reweighed : true;
  if (ticks) {
    const others: TickedSizes = product.sizes
      .filter((size) => size.sizeValueId !== sizeValueId)
      .map((size) => ({ sizeValueId: size.sizeValueId, weightCentigrams: size.weightCentigrams }));
    const outcome = saveSizes(state, role, {
      productId,
      sizes: ticked ? [...others, { sizeValueId, weightCentigrams: weight }] : others,
    });
    if (!outcome.ok) return stopped(outcome.message);
    next = outcome.state;
  }
  // As the server counts it: a removed price, or one a new weight took away.
  const cleared = !!current?.price && (!ticked || (reweighed && product.method === 'calculator'));
  if (!ticked) return { ...nothing, state: next, changed: true, cleared };
  const size = next.products.find((one) => one.id === productId)!.sizes.find((one) => one.sizeValueId === sizeValueId)!;
  const counted = size.quantity !== row.quantity;
  if (counted) {
    const outcome = setQuantity(next, role, { sizeId: size.id, quantity: row.quantity });
    if (!outcome.ok) return stopped(outcome.message);
    next = outcome.state;
  }
  return { ok: true as const, state: next, changed: ticks || counted, cleared, sizeId: size.id, priceVersionSeen: current?.priceVersion ?? null };
}

/** One row. A refused stock step keeps nothing of it; a refused price keeps the stock. */
function saveRow(state: PracticeProducts, role: TryAs, productId: string, row: StockTableRow): RowDone {
  const stock = rowStock(state, role, productId, row);
  if (!stock.ok) return { state, message: stock.message };
  const { price } = row;
  if (!price || !stock.sizeId) return { state: stock.state, message: null };

  const priced = ((): { state: PracticeProducts } | { message: string; stale?: true } => {
    if (!can(role, 'products.price') || changeMode(role) === 'none') return { message: MESSAGES.forbidden };
    const typed = typedPriceSchema.safeParse(price.paise);
    if (!typed.success || typed.data === undefined) return { message: MESSAGES.invalid_price };
    if (stock.priceVersionSeen !== null && price.expectedVersion !== stock.priceVersionSeen) return { message: MESSAGES.stale, stale: true };
    const outcome = savePrice(stock.state, role, { target: { type: 'size', id: stock.sizeId }, typedPricePaise: typed.data });
    return outcome.ok ? { state: outcome.state } : { message: outcome.message };
  })();
  if ('state' in priced) return { state: priced.state, message: null };
  // The price is as asked already.
  if (priced.message.startsWith(MESSAGES.nothing_changed)) return { state: stock.state, message: null };
  if (stock.cleared) {
    return { state, message: `${priced.message} Nothing in this row was saved, because the new weight would have removed its price.` };
  }
  if (!stock.changed) return { state: stock.state, message: priced.message };
  const why = priced.stale ? 'The price was not, because it was changed after you opened this page. Reload the page, then type it again.' : priced.message;
  return { state: stock.state, message: `Stock saved. ${why}` };
}

function saveTable(host: PracticeHost, input: SaveStockTableInput): PricingResult<StockTableSaved> {
  type Result = PricingResult<StockTableSaved>;
  if (!can(host.role, 'stock.edit')) return refuse('forbidden');
  const { productId, expectedVersion, token } = input;
  if (!Number.isSafeInteger(expectedVersion) || !token) return refuse('invalid_details');
  const rows = readRows(input.rows);
  if (!rows) return refuse('invalid_sizes');
  const work = (state: PracticeProducts): { state: PracticeProducts; answer: Result } => {
    const product = state.products.find((one) => one.id === productId);
    if (!product) return { state, answer: refuse('not_found') };
    if (product.state === 'archived') return { state, answer: refuse('archived') };
    if (versionOf(product) !== expectedVersion) return { state, answer: refuse('stale') };
    let next = state;
    const answers = rows.map((row) => {
      const done = saveRow(next, host.role, productId, row);
      next = done.state;
      const { sizeValueId } = row;
      return done.message === null ? { sizeValueId, ok: true } : { sizeValueId, ok: false, message: done.message };
    });
    if (next !== state) {
      // One save: the revision and each version move on once.
      next.revision = state.revision + 1;
      bumpVersions(state, next);
    }
    return { state: next, answer: { ok: true, version: versionOf(next.products.find((one) => one.id === productId)!), rows: answers } };
  };
  return once<Result>(
    host,
    token,
    `table:${productId}:${canonical({ expectedVersion, rows })}`,
    () => transact(host, work) ?? refusalOf(PRACTICE_ENDED),
    (answer) => answer.ok,
    () => refuse('invalid_details'),
  );
}

export function practiceSaves(host: PracticeHost): Pick<ProductDesk, 'saveField' | 'saveSetup' | 'saveTable'> {
  const setupFailed = (message: string): SetupAnswer => ({
    status: 'error',
    message,
    ...(message === PRACTICE_ENDED ? { reason: 'signed_out' as const } : {}),
  });
  return {
    saveField: (request) => answered<FieldAnswer>(host, (message) => ({ status: 'refused', message }), () => saveField(host, request)),
    saveSetup: (change) =>
      answered(host, setupFailed, () => transact(host, (state) => saveSetup(host.role, state, change)) ?? setupFailed(PRACTICE_ENDED)),
    saveTable: (input) =>
      answered<PricingResult<StockTableSaved>>(
        host,
        (message) => (message === PRACTICE_ENDED ? refuse('signed_out', message) : refuse('unavailable', message)),
        () => saveTable(host, input),
      ),
  };
}
