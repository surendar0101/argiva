// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
import {
  auditLogs,
  catalogPhotos,
  catalogPhotoUploads,
  catalogPieces,
  catalogProductOccasions,
  catalogProducts,
  catalogProductSizes,
  catalogProductStyles,
  categories,
  changeRequests,
  closeDb,
  getDb,
  occasions,
  silverCategories,
  sizeLists,
  sizeValues,
  stockSettings,
  styles,
  users,
  type UserRole,
} from '@argiva/db';
import type { ChargeLine } from '@argiva/pricing';
import { asc, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Viewer } from '../auth/guard';
import type { ProductDraft } from './product-draft';
import { getProduct, listProducts } from './product-reads';
import { archiveProduct, copyProduct, createProduct, restoreProduct, suggestProductCode, updateProduct } from './products';

const db = getDb();

type Result = { ok: boolean; reason?: string; message?: string };
function ok<T extends Result>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`refused: ${result.reason} (${result.message})`);
  return result as Extract<T, { ok: true }>;
}

let counter = 0;
const unique = (label: string) => `${label} ${++counter}`;
const NOWHERE = '00000000-0000-4000-8000-000000000000';

async function addPerson(role: UserRole): Promise<Viewer> {
  const [user] = await db
    .insert(users)
    .values({ email: `products-${role}-${++counter}@example.test`, name: `Products ${role}`, role })
    .returning();
  return { id: user!.id, name: user!.name, email: user!.email, role: role as Viewer['role'] };
}

const line: ChargeLine = { id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true };

let owner: Viewer;
let manager: Viewer;
let editor: Viewer;
let support: Viewer;
const people = () => ({ owner, manager, catalog_editor: editor, support });
let categoryId: string;
let closedCategoryId: string;
let silverId: string;
let closedSilverId: string;
let listId: string;
let sizeId12: string;
let sizeId14: string;
let occasionId: string;
let retiredOccasionId: string;
let styleId: string;

async function addCategory(name: string, isActive = true) {
  const [row] = await db
    .insert(categories)
    .values({ name, slug: `products-test-${++counter}-${Date.now()}`, isActive })
    .returning();
  return row!.id;
}
const categoryIds: string[] = [];
const silverIds: string[] = [];

async function addSilver(active = true) {
  const [row] = await db
    .insert(silverCategories)
    .values({
      name: unique('Product silver'),
      ratePaisePerGram: 10000,
      purity: '80',
      purityVerified: true,
      finish: 'oxidised',
      lines: [line],
      active,
    })
    .returning();
  silverIds.push(row!.id);
  return row!.id;
}

beforeAll(async () => {
  owner = await addPerson('owner');
  manager = await addPerson('manager');
  editor = await addPerson('catalog_editor');
  support = await addPerson('support');
  categoryId = await addCategory('Rings & Toe Rings');
  closedCategoryId = await addCategory('Closed', false);
  categoryIds.push(categoryId, closedCategoryId);
  silverId = await addSilver();
  closedSilverId = await addSilver(false);
  const [list] = await db.insert(sizeLists).values({ name: unique('Ring sizes') }).returning();
  listId = list!.id;
  const values = await db
    .insert(sizeValues)
    .values([
      { listId, label: '12', position: 0 },
      { listId, label: '14', position: 1 },
    ])
    .returning();
  [sizeId12, sizeId14] = [values[0]!.id, values[1]!.id];
  const tags = await db
    .insert(occasions)
    .values([{ name: unique('Wedding') }, { name: unique('Old'), retired: true }])
    .returning();
  [occasionId, retiredOccasionId] = [tags[0]!.id, tags[1]!.id];
  const [style] = await db.insert(styles).values({ name: unique('Antique') }).returning();
  styleId = style!.id;
});

async function emptyCatalog() {
  await db.delete(changeRequests).where(inArray(changeRequests.targetType, ['size_price', 'piece_price']));
  await db.delete(catalogProductOccasions);
  await db.delete(catalogProductStyles);
  await db.delete(catalogPhotoUploads);
  await db.delete(catalogPhotos);
  await db.delete(catalogPieces);
  await db.delete(catalogProductSizes);
  await db.delete(catalogProducts);
  await db.delete(stockSettings);
}

// The other files share this database and empty some of the tables these rows point at.
afterAll(async () => {
  await emptyCatalog();
  await db.delete(sizeValues);
  await db.delete(sizeLists);
  await db.delete(occasions);
  await db.delete(styles);
  await db.delete(silverCategories).where(inArray(silverCategories.id, silverIds));
  await db.delete(categories).where(inArray(categories.id, categoryIds));
  await closeDb();
});

const pieceRate = (over: Partial<ProductDraft> = {}): ProductDraft => ({
  name: 'Toe ring',
  code: `T-${++counter}`,
  categoryId,
  tracking: 'count',
  method: 'piece_rate',
  purity: '92.5',
  finish: 'plain',
  ...over,
});

const calculator = (over: Partial<ProductDraft> = {}): ProductDraft => ({
  name: 'Kada',
  code: `K-${++counter}`,
  categoryId,
  tracking: 'piece',
  method: 'calculator',
  silverCategoryId: silverId,
  ...over,
});

const full = (): ProductDraft =>
  calculator({
    sizeListId: listId,
    description: 'First line\nSecond line',
    careInstructions: 'Wipe',
    returnEligibility: '7 days',
    dimensions: '2 cm',
    shippingWeightCentigrams: 5000,
    packageNote: 'Box',
    searchTitle: 'Kada',
    searchDescription: 'A kada',
    soldAsPair: true,
    lowStockLimit: 3,
    occasionIds: [occasionId],
    styleIds: [styleId],
    lineOverrides: [{ kind: 'change', id: 'design', value: 500 }],
    shownFields: { weight: true, perPair: true, breakdownLineIds: ['design'] },
  });

async function make(draft: ProductDraft = pieceRate(), viewer = owner) {
  const saved = ok(await createProduct(viewer, draft));
  return { ...draft, id: saved.id, expectedVersion: saved.version };
}

const row = async (id: string) => (await db.select().from(catalogProducts).where(eq(catalogProducts.id, id)))[0]!;
const view = async (id: string) => ok(await getProduct(owner, id)).product;
const publish = (id: string) => db.update(catalogProducts).set({ state: 'published' }).where(eq(catalogProducts.id, id));
const sizeRows = (productId: string) =>
  db.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, productId)).orderBy(asc(catalogProductSizes.id));
const actions = async (id: string) =>
  (await db.select().from(auditLogs).where(eq(auditLogs.entityId, id)).orderBy(asc(auditLogs.createdAt))).map((r) => r.action);

const price = {
  priceBeforeGstPaise: 50000,
  priceFinalPaise: 50000,
  priceHandSet: true,
  priceInput: {
    method: 'piece_rate' as const,
    typedPricePaise: 50000,
    rounding: { stepPaise: 100 as const, mode: 'nearest' as const },
    gst: { enabled: false, rateBasisPoints: 300 },
  },
};

async function addSize(productId: string, over: Partial<typeof catalogProductSizes.$inferInsert> = {}) {
  const [size] = await db.insert(catalogProductSizes).values({ productId, ...over }).returning();
  return size!;
}

async function addPiece(productId: string, sizeId: string, state: 'waiting_price' | 'available' | 'sold' | 'withdrawn') {
  await db.insert(catalogPieces).values({ productId, sizeId, code: `PC-${++counter}`, state, weightCentigrams: 100 });
}

describe('who may do what with products', () => {
  const roles = ['owner', 'manager', 'catalog_editor', 'support'] as const;

  it.each(roles)('create, copy, read, list and suggest a code: %s', async (role) => {
    const viewer = people()[role];
    const { id } = await make();
    const allowed = role !== 'support';
    const results = [
      await createProduct(viewer, pieceRate()),
      await copyProduct(viewer, id, crypto.randomUUID()),
      await getProduct(viewer, id),
      await listProducts(viewer),
      await suggestProductCode(viewer, categoryId),
    ];
    expect(results.map((result) => result.ok)).toEqual(results.map(() => allowed));
  });

  it.each(roles)('edit a draft: %s', async (role) => {
    const product = await make();
    const result = await updateProduct(people()[role], { ...product, name: 'New name' });
    expect(result.ok).toBe(role !== 'support');
  });

  it.each(roles)('edit a published product: %s', async (role) => {
    const product = await make();
    await publish(product.id);
    const result = await updateProduct(people()[role], { ...product, name: 'New name' });
    if (role === 'owner' || role === 'manager') ok(result);
    else expect(result).toMatchObject({ reason: 'forbidden' });
    expect((await row(product.id)).name).toBe(result.ok ? 'New name' : 'Toe ring');
  });

  it.each(roles)('archive and restore: %s', async (role) => {
    const viewer = people()[role];
    const allowed = role === 'owner' || role === 'manager';
    const live = await make();
    expect((await archiveProduct(viewer, live)).ok).toBe(allowed);
    expect((await row(live.id)).state).toBe(allowed ? 'archived' : 'draft');
    const gone = await make();
    const { version } = ok(await archiveProduct(owner, gone));
    expect((await restoreProduct(viewer, { id: gone.id, expectedVersion: version })).ok).toBe(allowed);
    expect((await row(gone.id)).state).toBe(allowed ? 'draft' : 'archived');
  });

  it('goes by the role in the database', async () => {
    const product = await make();
    expect(await archiveProduct({ ...editor, role: 'owner' }, product)).toMatchObject({ reason: 'forbidden' });
  });

  it.each(roles)('cannot edit an archived product: %s', async (role) => {
    const product = await make();
    const { version } = ok(await archiveProduct(owner, product));
    const result = await updateProduct(people()[role], { ...product, expectedVersion: version, name: 'New' });
    expect(result).toMatchObject({ ok: false, reason: role === 'support' ? 'forbidden' : 'archived' });
  });
});

describe('creating and changing a product', () => {
  it('saves a bare draft with defaults', async () => {
    const draft = pieceRate({ code: ' ab-1x ' });
    const { id } = await make(draft, editor);
    expect(await view(id)).toMatchObject({
      code: 'AB-1X',
      state: 'draft',
      version: 1,
      silverCategoryId: null,
      purity: '92.5',
      purityVerified: false,
      finish: 'plain',
      sizeListId: null,
      description: null,
      soldAsPair: false,
      lowStockLimit: null,
      occasionIds: [],
      styleIds: [],
      lineOverrides: [],
      shownFields: { weight: false, perPair: false, breakdownLineIds: [] },
      composition: { purity: '92.5', purityVerified: false, finish: 'plain' },
      sizes: [],
      pieces: [],
      pendingPriceRequests: [],
    });
    expect(await actions(id)).toEqual(['product.saved']);
  });

  it('keeps every field, and takes a calculator product silver from its category', async () => {
    const draft = { ...full(), purity: '60' as const, finish: 'plain' as const, purityVerified: false };
    const { id } = await make(draft);
    const { purity, purityVerified, finish, ...kept } = draft;
    expect([purity, purityVerified, finish]).toBeDefined();
    expect(await view(id)).toMatchObject({
      ...kept,
      purity: null,
      purityVerified: null,
      finish: null,
      composition: { purity: '80', purityVerified: true, finish: 'oxidised' },
    });
  });

  it('stores no silver category or charge changes for piece rate', async () => {
    const { id } = await make(pieceRate({ silverCategoryId: silverId, lineOverrides: [{ kind: 'remove', id: 'design' }] }));
    expect(await row(id)).toMatchObject({ silverCategoryId: null, lineOverrides: [] });
  });

  it.each<[string, () => Partial<ProductDraft>, string]>([
    ['no name', () => ({ name: '  ' }), 'invalid_name'],
    ['a name over 80', () => ({ name: 'a'.repeat(81) }), 'invalid_name'],
    ['no code', () => ({ code: '' }), 'invalid_code'],
    ['a code over 30', () => ({ code: 'A'.repeat(31) }), 'invalid_code'],
    ['a code with a space', () => ({ code: 'AB 1' }), 'invalid_code'],
    ['a code of hyphens', () => ({ code: '---' }), 'invalid_code'],
    ['a text over 4000', () => ({ description: 'a'.repeat(4001) }), 'invalid_text'],
    ['a control character', () => ({ packageNote: 'a\u0000b' }), 'invalid_text'],
    ['a negative low-stock limit', () => ({ lowStockLimit: -1 }), 'invalid_limit'],
    ['a fractional low-stock limit', () => ({ lowStockLimit: 1.5 }), 'invalid_limit'],
    ['a negative shipping weight', () => ({ shippingWeightCentigrams: -1 }), 'invalid_weight'],
    ['no purity for piece rate', () => ({ purity: null }), 'invalid_purity'],
    ['no finish for piece rate', () => ({ finish: null }), 'invalid_finish'],
    ['an unknown category', () => ({ categoryId: NOWHERE }), 'invalid_category'],
    ['a closed category', () => ({ categoryId: closedCategoryId }), 'invalid_category'],
    ['calculator without silver', () => ({ method: 'calculator' }), 'invalid_silver_category'],
    ['unknown silver', () => ({ method: 'calculator', silverCategoryId: NOWHERE }), 'invalid_silver_category'],
    ['deactivated silver', () => ({ method: 'calculator', silverCategoryId: closedSilverId }), 'invalid_silver_category'],
    ['an unknown size list', () => ({ sizeListId: NOWHERE }), 'invalid_size_list'],
    ['an unknown occasion', () => ({ occasionIds: [NOWHERE] }), 'invalid_occasions'],
    ['a retired occasion', () => ({ occasionIds: [retiredOccasionId] }), 'invalid_occasions'],
    ['an unknown style', () => ({ styleIds: [NOWHERE] }), 'invalid_styles'],
    [
      'a change to a charge that is not there',
      () => ({ method: 'calculator', silverCategoryId: silverId, lineOverrides: [{ kind: 'change', id: 'nope', value: 1 }] }),
      'invalid_lines',
    ],
    [
      'a negative charge',
      () => ({ method: 'calculator', silverCategoryId: silverId, lineOverrides: [{ kind: 'change', id: 'design', value: -1 }] }),
      'invalid_lines',
    ],
  ])('refuses %s', async (_, over, reason) => {
    expect(await createProduct(owner, pieceRate(over()))).toMatchObject({ ok: false, reason });
  });

  it('refuses a product code already used, whatever the capitals', async () => {
    const first = await make();
    const second = await make();
    expect(await createProduct(owner, pieceRate({ code: first.code.toLowerCase() }))).toMatchObject({ reason: 'duplicate_code' });
    expect(await updateProduct(owner, { ...second, code: first.code })).toMatchObject({ reason: 'duplicate_code' });
  });

  it('refuses an out-of-date save and a save that changes nothing', async () => {
    const product = await make(full());
    expect(await updateProduct(owner, product)).toMatchObject({ reason: 'nothing_changed' });
    expect(ok(await updateProduct(owner, { ...product, name: 'Second' })).version).toBe(2);
    expect(await updateProduct(manager, { ...product, name: 'Third' })).toMatchObject({ reason: 'stale' });
    expect(await archiveProduct(owner, product)).toMatchObject({ reason: 'stale' });
    expect((await row(product.id)).name).toBe('Second');
    expect(await actions(product.id)).toEqual(['product.saved', 'product.saved']);
  });

  it('keeps references that were retired after they were chosen', async () => {
    const silver = await addSilver();
    const category = await addCategory('Soon closed');
    categoryIds.push(category);
    const [style] = await db.insert(styles).values({ name: unique('Fading') }).returning();
    const product = await make(calculator({ categoryId: category, silverCategoryId: silver, styleIds: [style!.id] }));
    await db.update(silverCategories).set({ active: false, lines: [] }).where(eq(silverCategories.id, silver));
    await db.update(categories).set({ isActive: false }).where(eq(categories.id, category));
    await db.update(styles).set({ retired: true }).where(eq(styles.id, style!.id));
    ok(await updateProduct(editor, { ...product, name: 'Still fine' }));
  });

  it.each(['tracking', 'method'] as const)('changes %s only on a draft with no pieces', async (field) => {
    const change: Partial<ProductDraft> =
      field === 'tracking' ? { tracking: 'count' } : { method: 'piece_rate', purity: '80', finish: 'plain' };
    const free = await make(calculator());
    ok(await updateProduct(owner, { ...free, ...change }));
    const live = await make(calculator());
    await publish(live.id);
    expect(await updateProduct(owner, { ...live, ...change })).toMatchObject({ reason: 'structure_locked' });
    const used = await make(calculator());
    const size = await addSize(used.id);
    await addPiece(used.id, size.id, 'withdrawn');
    expect(await updateProduct(owner, { ...used, ...change })).toMatchObject({ reason: 'structure_locked' });
  });

  it.each<[string, 'tracking' | 'method', Partial<typeof catalogProductSizes.$inferInsert>]>([
    ['stock', 'tracking', { quantity: 1 }],
    ['stock', 'method', { quantity: 1 }],
    ['a price', 'tracking', price],
    ['a price', 'method', price],
  ])('refuses while a size has %s: changing %s', async (_, field, held) => {
    const product = await make(pieceRate());
    await addSize(product.id, held);
    const change: Partial<ProductDraft> =
      field === 'tracking' ? { tracking: 'piece' } : { method: 'calculator', silverCategoryId: silverId };
    expect(await updateProduct(owner, { ...product, ...change })).toMatchObject({ reason: 'structure_locked' });
    ok(await updateProduct(owner, { ...product, name: 'Other details still save' }));
  });

  it('changes tracking while the size rows are empty', async () => {
    const product = await make(pieceRate());
    await addSize(product.id);
    ok(await updateProduct(owner, { ...product, tracking: 'piece' }));
  });

  it.each<[string, Partial<typeof catalogProductSizes.$inferInsert> | 'piece']>([
    ['stock', { quantity: 1 }],
    ['a price', price],
    ['a piece', 'piece'],
  ])('keeps the size list while a size has %s', async (_, held) => {
    const product = await make(pieceRate({ sizeListId: listId }));
    const size = await addSize(product.id, { sizeValueId: sizeId12, ...(held === 'piece' ? {} : held) });
    if (held === 'piece') await addPiece(product.id, size.id, 'sold');
    expect(await updateProduct(owner, { ...product, sizeListId: null })).toMatchObject({ reason: 'sizes_in_use' });
    expect(await sizeRows(product.id)).toHaveLength(1);
  });

  it.each([
    ['from a list to one size', true],
    ['from one size to a list', false],
  ])('removes empty size rows when the list changes %s', async (_, fromList) => {
    const product = await make(pieceRate({ sizeListId: fromList ? listId : null }));
    const size = await addSize(product.id, { sizeValueId: fromList ? sizeId12 : null });
    const [request] = await db
      .insert(changeRequests)
      .values({ targetType: 'size_price', targetId: size.id, baseVersion: 1, after: {}, requestedBy: manager.id })
      .returning();
    ok(await updateProduct(owner, { ...product, sizeListId: fromList ? null : listId }));
    expect(await sizeRows(product.id)).toEqual([]);
    const [after] = await db.select().from(changeRequests).where(eq(changeRequests.id, request!.id));
    expect(after!.status).toBe('superseded');
    const audit = await db.select().from(auditLogs).where(eq(auditLogs.entityId, request!.id));
    expect(audit).toMatchObject([
      {
        userId: owner.id,
        action: 'change_request.superseded',
        entityType: 'change_request',
        details: { replacedBy: null, targetType: 'size_price', itemId: size.id },
      },
    ]);
    const saves = await db.select().from(auditLogs).where(eq(auditLogs.entityId, product.id)).orderBy(asc(auditLogs.createdAt));
    expect(saves.at(-1)!.details).toMatchObject({ removedSizes: 1 });
  });
});

describe('what a person may send', () => {
  it.each([null, undefined, 'x', 7])('refuses %j as the thing to archive or restore', async (target) => {
    expect(await archiveProduct(owner, target as never)).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await restoreProduct(owner, target as never)).toMatchObject({ ok: false, reason: 'invalid_details' });
  });

  it.each([undefined, '1', 1.5, Number.NaN, 2 ** 60])('refuses %s as the version being changed', async (version) => {
    const product = await make();
    const target = { ...product, name: 'Other', expectedVersion: version as number };
    expect(await updateProduct(owner, target)).toMatchObject({ reason: 'invalid_details' });
    expect(await archiveProduct(owner, target)).toMatchObject({ reason: 'invalid_details' });
    expect(await restoreProduct(owner, target)).toMatchObject({ reason: 'invalid_details' });
  });

  it.each<[string, unknown]>([
    ['text for an amount', [{ kind: 'change', id: 'design', value: '5' }]],
    ['a fraction', [{ kind: 'change', id: 'design', value: 1.5 }]],
    ['a negative amount', [{ kind: 'change', id: 'design', value: -1 }]],
    ['an amount too large', [{ kind: 'change', id: 'design', value: 2 ** 40 }]],
    ['no amount', [{ kind: 'change', id: 'design' }]],
    ['no charge named', [{ kind: 'remove' }]],
    ['a bad charge name', [{ kind: 'remove', id: 'not a name' }]],
    ['an unknown kind', [{ kind: 'double', id: 'design' }]],
    ['no kind', [{}]],
    ['not a change', ['x']],
    ['an empty addition', [{ kind: 'add' }]],
    ['not a list', 'x'],
  ])('explains charge changes with %s in plain words', async (_, lineOverrides) => {
    const result = await createProduct(owner, calculator({ lineOverrides: lineOverrides as never }));
    expect(result).toMatchObject({ ok: false, reason: 'invalid_lines' });
    const { message } = result as { message: string };
    expect(message).toMatch(/^(Charge 1: [a-z]|Check the charges)/);
    expect(message).not.toMatch(/invalid|expected|input|received|too big|too small/i);
  });

  it('ignores a state, version, piece number or price that it is sent', async () => {
    const extra = {
      state: 'published',
      version: 40,
      nextPieceNumber: 90,
      sizes: [{ quantity: 5 }],
      pieces: [{ code: 'X-1' }],
      priceFinalPaise: 100,
      createdAt: new Date(0),
    };
    const created = await make({ ...pieceRate(), ...extra });
    expect(await row(created.id)).toMatchObject({ state: 'draft', version: 1, nextPieceNumber: 1 });
    ok(await updateProduct(owner, { ...created, ...extra, name: 'Renamed' }));
    expect(await row(created.id)).toMatchObject({ state: 'draft', version: 2, nextPieceNumber: 1 });
    expect((await row(created.id)).createdAt.getTime()).toBeGreaterThan(0);
    expect(await view(created.id)).toMatchObject({ sizes: [], pieces: [] });
  });

  it.each<[string, Record<string, unknown>, string]>([
    ['a number for a name', { name: 5 }, 'invalid_name'],
    ['a number for a code', { code: 5 }, 'invalid_code'],
    ['an unknown tracking', { tracking: 'weight' }, 'invalid_details'],
    ['an unknown method', { method: 'free' }, 'invalid_details'],
    ['text for sold as a pair', { soldAsPair: 'yes' }, 'invalid_details'],
    ['text for a limit', { lowStockLimit: '2' }, 'invalid_limit'],
    ['text for occasions', { occasionIds: 'all' }, 'invalid_occasions'],
    ['a number for a description', { description: 5 }, 'invalid_text'],
    ['a list for shown fields', { shownFields: [] }, 'invalid_details'],
  ])('refuses %s', async (_, wrong, reason) => {
    expect(await createProduct(owner, { ...pieceRate(), ...wrong })).toMatchObject({ ok: false, reason });
  });

  it('lets one of two saves at the same moment have a code', async () => {
    const code = `RACE-${++counter}`;
    const results = await Promise.all([
      createProduct(owner, pieceRate({ code })),
      createProduct(manager, pieceRate({ code })),
    ]);
    expect(results.map((result) => (result.ok ? 'ok' : result.reason)).sort()).toEqual(['duplicate_code', 'ok']);
  });
});

describe('shown breakdown lines and the number of charges', () => {
  const added = (id: string): ChargeLine => ({ ...line, id });
  const shown = (...breakdownLineIds: string[]) => ({ weight: true, perPair: false, breakdownLineIds });

  it('keeps only the charges the product has', async () => {
    const product = await make(
      calculator({
        lineOverrides: [{ kind: 'add', line: added('extra') }],
        shownFields: shown('design', 'unknown', 'extra', 'design'),
      }),
    );
    expect((await row(product.id)).shownFields).toEqual(shown('design', 'extra'));
    // Sending the unknown one again is no change.
    expect(
      await updateProduct(owner, { ...product, shownFields: shown('design', 'extra', 'unknown') }),
    ).toMatchObject({ reason: 'nothing_changed' });
    ok(await updateProduct(owner, { ...product, lineOverrides: [{ kind: 'remove', id: 'design' }] }));
    expect((await row(product.id)).shownFields).toEqual(shown());
  });

  it('keeps none for piece rate', async () => {
    const { id } = await make(pieceRate({ shownFields: shown('design') }));
    expect((await row(id)).shownFields).toEqual(shown());
  });

  it('refuses charge changes that make more than 20 charges', async () => {
    // The category has one charge.
    const additions = (count: number) => Array.from({ length: count }, (_, i) => ({ kind: 'add' as const, line: added(`a${i}`) }));
    ok(await createProduct(owner, calculator({ lineOverrides: additions(19) })));
    expect(await createProduct(owner, calculator({ lineOverrides: additions(20) }))).toMatchObject({ reason: 'invalid_lines' });
    ok(await createProduct(owner, calculator({ lineOverrides: [...additions(20), { kind: 'remove', id: 'design' }] })));
  });
});

describe('archive and restore', () => {
  it('archives, restores as a draft, and records both', async () => {
    const product = await make();
    await publish(product.id);
    const archived = ok(await archiveProduct(manager, product));
    expect(await archiveProduct(owner, { id: product.id, expectedVersion: archived.version })).toMatchObject({
      reason: 'nothing_changed',
    });
    expect(await restoreProduct(owner, product)).toMatchObject({ reason: 'stale' });
    ok(await restoreProduct(manager, { id: product.id, expectedVersion: archived.version }));
    expect((await row(product.id)).state).toBe('draft');
    expect(await actions(product.id)).toEqual(['product.saved', 'product.archived', 'product.restored']);
  });

  it('refuses a product that is not there', async () => {
    const target = { id: NOWHERE, expectedVersion: 1 };
    expect(await archiveProduct(owner, target)).toMatchObject({ reason: 'not_found' });
    expect(await getProduct(owner, 'nonsense')).toMatchObject({ reason: 'not_found' });
    expect(await copyProduct(owner, NOWHERE, crypto.randomUUID())).toMatchObject({ reason: 'not_found' });
  });
});

describe('copying', () => {
  it('keeps details, silver, sizes and charges, and no prices, quantities or pieces', async () => {
    const source = await make(full());
    const size = await addSize(source.id, { sizeValueId: sizeId14, quantity: 4, weightCentigrams: 700, ...price });
    await addSize(source.id, { sizeValueId: sizeId12 });
    await addPiece(source.id, size.id, 'available');
    await db.update(catalogProducts).set({ state: 'published', nextPieceNumber: 9 }).where(eq(catalogProducts.id, source.id));

    const copied = ok(await copyProduct(editor, source.id, crypto.randomUUID()));
    const [from, copy] = [await view(source.id), await view(copied.id)];
    const { id, code, name, state, version, createdAt, updatedAt, sizes, pieces, ...details } = from;
    expect([id, code, name, state, version, createdAt, updatedAt, pieces]).toBeDefined();
    expect(copy).toMatchObject({ ...details, state: 'draft', version: 1, name: 'Kada (copy)', pieces: [] });
    expect(copy.code).not.toBe(source.code);
    expect(copy.code).toBe(copied.code);
    expect(copy.sizes.map((s) => [s.sizeValueId, s.weightCentigrams, s.quantity, s.price])).toEqual(
      sizes.map((s) => [s.sizeValueId, s.weightCentigrams, 0, null]),
    );
    expect((await row(copied.id)).nextPieceNumber).toBe(1);
    expect(await actions(copied.id)).toEqual(['product.copied']);
  });

  it('keeps the copied name within 80 characters', async () => {
    const { id } = await make(pieceRate({ name: 'a'.repeat(80) }));
    const copied = ok(await copyProduct(owner, id, crypto.randomUUID()));
    expect((await row(copied.id)).name).toBe(`${'a'.repeat(73)} (copy)`);
  });
});

describe('reading and listing', () => {
  it('shows sizes in list order with their labels and prices, and pieces', async () => {
    const product = await make(calculator({ sizeListId: listId }));
    const large = await addSize(product.id, { sizeValueId: sizeId14, ...price });
    await addSize(product.id, { sizeValueId: sizeId12 });
    await addPiece(product.id, large.id, 'available');
    const found = await view(product.id);
    expect(found.sizes.map((size) => [size.label, size.price])).toEqual([
      ['12', null],
      ['14', { beforeGstPaise: 50000, finalPaise: 50000, handSet: true, input: price.priceInput }],
    ]);
    expect(found.pieces).toMatchObject([{ sizeId: large.id, state: 'available', weightCentigrams: 100, price: null }]);
  });

  it('searches by name or code and filters by state and stock', async () => {
    await emptyCatalog();
    const draft = await make(pieceRate({ name: 'Plain 100% band', code: 'BAND-1' }));
    const live = await make(pieceRate({ name: 'Anklet', code: 'ANK-1' }));
    await publish(live.id);
    const gone = await make(pieceRate({ name: 'Old band', code: 'OLD-1' }));
    ok(await archiveProduct(owner, gone));
    const codes = async (query?: Parameters<typeof listProducts>[1]) =>
      ok(await listProducts(editor, query)).products.map((product) => product.code).sort();

    expect(await codes()).toEqual(['ANK-1', 'BAND-1']);
    expect(await codes({ filter: 'draft' })).toEqual(['BAND-1']);
    expect(await codes({ filter: 'archived' })).toEqual(['OLD-1']);
    expect(await codes({ search: 'band' })).toEqual(['BAND-1']);
    expect(await codes({ search: 'ank-' })).toEqual(['ANK-1']);
    expect(await codes({ search: '%' })).toEqual(['BAND-1']);
    expect(await codes({ search: '_' })).toEqual([]);
    expect(await listProducts(owner, { filter: 'nope' as 'draft' })).toMatchObject({ reason: 'invalid_details' });

    // No size rows yet: nothing counted by size is waiting or low.
    expect(await codes({ filter: 'waiting_price' })).toEqual([]);
    expect(await codes({ filter: 'low_stock' })).toEqual([]);
    await addSize(draft.id, { quantity: 1 });
    await addSize(live.id, { quantity: 2, ...price });
    expect(await codes({ filter: 'waiting_price' })).toEqual(['BAND-1']);
    expect(await codes({ filter: 'low_stock' })).toEqual(['BAND-1']);
    await db.insert(stockSettings).values({ lowStockLimit: 2 });
    expect(await codes({ filter: 'low_stock' })).toEqual(['ANK-1', 'BAND-1']);
    await db.update(catalogProducts).set({ lowStockLimit: 0 }).where(eq(catalogProducts.id, draft.id));
    expect(await codes({ filter: 'low_stock' })).toEqual(['ANK-1']);
  });
});

describe('low stock', () => {
  it('counts only products that have stock to run low', async () => {
    await emptyCatalog();
    const noSizes = await make(pieceRate({ code: 'C-NONE' }));
    const sized = await make(pieceRate({ code: 'C-ZERO' }));
    await addSize(sized.id);
    const noPieces = await make(calculator({ code: 'P-NONE' }));
    await addSize(noPieces.id);
    const soldOut = await make(calculator({ code: 'P-SOLD' }));
    await addPiece(soldOut.id, (await addSize(soldOut.id)).id, 'sold');
    const low = async () => ok(await listProducts(owner, { filter: 'low_stock' })).products.map((p) => p.code);
    expect((await low()).sort()).toEqual(['C-ZERO', 'P-SOLD']);
    expect(noSizes.code).toBe('C-NONE');

    ok(await archiveProduct(owner, sized));
    ok(await archiveProduct(owner, soldOut));
    expect(await low()).toEqual([]);
    const archived = ok(await listProducts(owner, { filter: 'archived' })).products;
    expect(archived.map((p) => p.lowStock)).toEqual([false, false]);
  });
});

describe('suggesting a code', () => {
  it('uses the category initials and the first free number', async () => {
    await emptyCatalog();
    expect(ok(await suggestProductCode(editor, categoryId)).code).toBe('RTR-1');
    await make(pieceRate({ code: 'RTR-1' }));
    await make(pieceRate({ code: 'RTR-3' }));
    expect(ok(await suggestProductCode(owner, categoryId)).code).toBe('RTR-2');
    expect(await suggestProductCode(owner, NOWHERE)).toMatchObject({ reason: 'invalid_category' });
  });
});
