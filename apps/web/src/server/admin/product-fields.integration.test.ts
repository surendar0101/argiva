// Field saves (product-fields.ts), Undo of Archive and one copy per tap (products.ts). Runs against
// the throwaway Postgres (pnpm test:integration).
import { adminOnce, catalogPhotos, catalogProducts, catalogProductSizes, categories, changeRequests, occasions, silverCategories, sizeLists, styles, users } from '@argiva/db';
import { eq, sql, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, NOWHERE, ok, priceColumns } from '../../../test/catalog-fixtures';
import type { Viewer } from '../auth/guard';
import type { ProductDraft } from './product-draft';
import type { ChargeOverride } from '@argiva/pricing';
import { createSaveEngine } from '../../modules/products/saves/engine';
import { createKeptStore } from '../../modules/products/saves/kept-store';
import { fieldValues, saveProductField, type FieldAnswer, type FieldName, type FieldSave } from './product-fields';
import { getProduct } from './product-reads';
import { PUBLISH_SILVER_DEACTIVATED } from '../../lib/refusal-messages';
import { readGuide } from './guide';
import { setPhotoAlt } from './photos';
import { archiveProduct, copyProduct, createProduct, restoreProduct, undoArchive, updateProduct } from './products';
import { publishProduct, unpublishProduct } from './publishing';
import { saveSizes } from './stock';
import { addPieces } from './pieces';

const f = catalogFixtures('fields');
beforeAll(() => f.setUp());
afterAll(async () => {
  await db.delete(adminOnce);
  await f.emptyCatalog();
  await db.delete(silverCategories).where(inArray(silverCategories.id, others));
  await f.tearDown();
});

const full = { description: 'A plain band.', careInstructions: 'Keep dry.' };

/** A save as a screen makes it: from the stored value and the current version, with a new token. */
async function save(
  who: Viewer,
  productId: string,
  field: FieldSave['field'],
  base: unknown,
  value: unknown,
  over: Partial<FieldSave> = {},
): Promise<FieldAnswer> {
  const seenVersion = (await f.product(productId)).version;
  return saveProductField(who, { person: who.id, productId, field, base, value, token: crypto.randomUUID(), seenVersion, ...over });
}
const saves = async (id: string) => (await f.audit(id)).filter((row) => row.action === 'product.saved').length;

async function addPhotoRow(productId: string, over: Partial<typeof catalogPhotos.$inferInsert> = {}) {
  await db
    .insert(catalogPhotos)
    .values({ productId, position: 0, keyPrefix: `photos/${productId}/${f.next()}`, width: 640, height: 480, alt: 'x', createdBy: f.owner.id, ...over });
}

/** A product by count with everything publishing needs. */
async function ready(over: Partial<ProductDraft> = {}) {
  const { product, size } = await f.withSize(f.draft({ tracking: 'count', ...full, ...over }), priceColumns);
  await addPhotoRow(product.id);
  return { product, size };
}

async function published(over: Partial<ProductDraft> = {}) {
  const made = await ready(over);
  const { version } = ok(await publishProduct(f.owner, { id: made.product.id, expectedVersion: made.product.expectedVersion }));
  return { ...made, version };
}

describe('saveProductField', () => {
  it('keeps two people’s saves of different fields from the same starting page, and tells each of the other', async () => {
    const product = await f.make(f.draft({ name: 'Ring' }));
    const seenVersion = product.expectedVersion;
    const first = await save(f.owner, product.id, 'name', 'Ring', 'Ring, wide', { seenVersion });
    expect(first).toMatchObject({ status: 'saved', version: seenVersion + 1, others: [] });
    const second = await save(f.manager, product.id, 'description', null, 'Plain.', { seenVersion });
    expect(second).toMatchObject({
      status: 'saved',
      version: seenVersion + 2,
      others: [{ field: 'name', by: f.owner.name, at: expect.any(String) as string }],
    });
    // The first person, having seen only their own save, is told of the second's on their next one.
    const third = await save(f.owner, product.id, 'careInstructions', null, 'Keep dry.', { seenVersion: seenVersion + 1 });
    expect(third).toMatchObject({ status: 'saved', others: [{ field: 'description', by: f.manager.name }] });
    expect((third as { others: unknown[] }).others).toHaveLength(1);
    expect(await f.product(product.id)).toMatchObject({ name: 'Ring, wide', description: 'Plain.', careInstructions: 'Keep dry.' });
    // Nothing they have already been told of is told again.
    expect(await save(f.owner, product.id, 'packageNote', null, 'Box')).toMatchObject({ status: 'saved', others: [] });
  });

  it('answers conflict with their value, name and time for the same field, and Keep mine then saves', async () => {
    const product = await f.make(f.draft({ name: 'Ring' }));
    ok(await updateProduct(f.manager, { ...product, name: 'Theirs' }));
    const writtenBefore = await saves(product.id);
    const token = crypto.randomUUID();
    const answer = await save(f.owner, product.id, 'name', 'Ring', 'Mine', { token });
    expect(answer).toEqual({ status: 'conflict', theirs: 'Theirs', mine: false, by: f.manager.name, at: expect.any(String) as string });
    expect((await f.product(product.id)).name).toBe('Theirs');
    expect(await saves(product.id)).toBe(writtenBefore);
    // The conflict is not the token's answer.
    expect(await save(f.owner, product.id, 'name', 'Theirs', 'Mine', { token })).toMatchObject({ status: 'saved' });
    expect((await f.product(product.id)).name).toBe('Mine');
  });

  it('names who changed that field, not who changed the product last', async () => {
    const product = await f.make(f.draft({ name: 'Ring' }));
    const one = ok(await updateProduct(f.manager, { ...product, name: 'Theirs' }));
    ok(await updateProduct(f.editor, { ...product, name: 'Theirs', description: 'Other.', expectedVersion: one.version }));
    expect(await save(f.owner, product.id, 'name', 'Ring', 'Mine')).toMatchObject({ status: 'conflict', by: f.manager.name });
  });

  it('names nobody when History has no entry for the stored value', async () => {
    const product = await f.make(f.draft({ name: 'Ring' }));
    ok(await updateProduct(f.manager, { ...product, name: 'Theirs' }));
    await db.update(catalogProducts).set({ name: 'Changed by hand', updatedBy: f.manager.id }).where(eq(catalogProducts.id, product.id));
    expect(await save(f.owner, product.id, 'name', 'Ring', 'Mine')).toEqual({
      status: 'conflict',
      theirs: 'Changed by hand',
      mine: false,
      by: null,
      at: null,
    });
  });

  it('answers saved for the value already stored, and writes nothing', async () => {
    const product = await f.make(f.draft({ name: 'Ring', description: 'Plain.' }));
    const before = await f.product(product.id);
    // Whatever the base was, and however the text is spaced.
    expect(await save(f.owner, product.id, 'name', 'Old', '  Ring ')).toMatchObject({ status: 'saved', version: before.version });
    expect(await save(f.owner, product.id, 'packageNote', null, '')).toMatchObject({ status: 'saved', version: before.version });
    expect(await f.product(product.id)).toEqual(before);
    expect(await saves(product.id)).toBe(1);
  });

  it('compares lists without their order, and empty text with nothing', async () => {
    const product = await f.make(f.draft({ shownFields: { weight: false, perPair: false, breakdownLineIds: [] } }));
    // Empty text is what a box holds where nothing is stored: no conflict.
    expect(await save(f.owner, product.id, 'description', '', 'Plain.')).toMatchObject({ status: 'saved' });
    const calc = await f.make(f.calculator({ shownFields: { weight: true, perPair: false, breakdownLineIds: ['design'] } }));
    const shown = { breakdownLineIds: ['design'], perPair: false, weight: true };
    expect(await save(f.owner, calc.id, 'shownFields', shown, { ...shown, weight: false })).toMatchObject({ status: 'saved' });
    expect((await f.product(calc.id)).shownFields).toEqual({ ...shown, weight: false });
  });

  it('writes once for a repeated token, also when both arrive together, with one History entry', async () => {
    const product = await f.make(f.draft({ name: 'Ring' }));
    const input = { person: f.owner.id, productId: product.id, field: 'name' as const, base: 'Ring', value: 'Once', token: crypto.randomUUID(), seenVersion: 1 };
    const [first, second] = await Promise.all([saveProductField(f.owner, input), saveProductField(f.owner, input)]);
    expect(first).toMatchObject({ status: 'saved', version: 2 });
    expect(second).toEqual(first);
    expect(await saveProductField(f.owner, input)).toEqual(first);
    expect((await f.product(product.id)).version).toBe(2);
    expect(await saves(product.id)).toBe(2);
    // The token stands for that one save: another value, field or person is not answered with it.
    for (const other of [
      saveProductField(f.owner, { ...input, value: 'Twice' }),
      saveProductField(f.owner, { ...input, field: 'description' }),
      saveProductField(f.manager, { ...input, person: f.manager.id }),
    ]) {
      expect(await other).toMatchObject({ status: 'refused' });
    }
  });

  it('refuses emptying what a live product needs, and lets the same token work later', async () => {
    const live = await published();
    const id = live.product.id;
    const token = crypto.randomUUID();
    const answer = await save(f.owner, id, 'careInstructions', 'Keep dry.', '', { token });
    expect(answer).toEqual({ status: 'refused', message: 'A live product needs care instructions.' });
    expect(await save(f.manager, id, 'description', 'A plain band.', null)).toEqual({
      status: 'refused',
      message: 'A live product needs a description.',
    });
    expect((await f.product(id)).careInstructions).toBe('Keep dry.');
    ok(await unpublishProduct(f.owner, { id, expectedVersion: live.version }));
    expect(await save(f.owner, id, 'careInstructions', 'Keep dry.', '', { token })).toMatchObject({ status: 'saved' });
  });

  it('keeps updateProduct’s own words for the same rule', async () => {
    const live = await published();
    const refused = await updateProduct(f.owner, { ...live.product, careInstructions: null, expectedVersion: live.version });
    expect(refused).toMatchObject({ reason: 'needed_while_published', message: expect.stringMatching(/^A published product must keep/) as string });
  });

  it('refuses an Editor on a live product, and anyone who may not edit', async () => {
    const live = await published();
    for (const who of [f.editor, { ...f.editor, role: 'owner' as const }, f.support]) {
      expect(await save(who, live.product.id, 'name', live.product.name, 'Mine')).toMatchObject({ status: 'refused' });
    }
    expect((await f.product(live.product.id)).name).toBe(live.product.name);
  });

  it('answers moved for an archived product', async () => {
    const product = await f.make();
    ok(await archiveProduct(f.manager, { id: product.id, expectedVersion: product.expectedVersion }));
    expect(await save(f.owner, product.id, 'name', 'Toe ring', 'Mine', { seenVersion: product.expectedVersion })).toEqual({
      status: 'moved',
      state: 'archived',
      by: f.manager.name,
      at: expect.any(String) as string,
    });
    expect((await f.product(product.id)).name).toBe('Toe ring');
  });

  it('answers moved when the product was published after the page was opened', async () => {
    const { product } = await ready();
    const { version } = ok(await publishProduct(f.manager, { id: product.id, expectedVersion: product.expectedVersion }));
    for (const who of [f.owner, f.editor]) {
      expect(await save(who, product.id, 'name', 'Toe ring', 'Mine', { seenVersion: product.expectedVersion })).toEqual({
        status: 'moved',
        state: 'published',
        by: f.manager.name,
        at: expect.any(String) as string,
      });
    }
    // A page opened on the live product goes on saving, also after others' changes to it.
    expect(await save(f.owner, product.id, 'name', 'Toe ring', 'Mine', { seenVersion: version })).toMatchObject({ status: 'saved' });
    expect(await save(f.manager, product.id, 'packageNote', null, 'Box', { seenVersion: version })).toMatchObject({ status: 'saved' });
  });

  it('lets an Editor go on with a product unpublished after the page was opened', async () => {
    const live = await published();
    ok(await unpublishProduct(f.owner, { id: live.product.id, expectedVersion: live.version }));
    expect(await save(f.editor, live.product.id, 'name', 'Toe ring', 'Mine', { seenVersion: live.version })).toMatchObject({ status: 'saved' });
  });

  it('applies the same checks as a full save', async () => {
    const taken = await f.make();
    const product = await f.make();
    const message = async (field: FieldSave['field'], base: unknown, value: unknown) => {
      const answer = await save(f.owner, product.id, field, base, value);
      expect(answer.status).toBe('refused');
      return (answer as { message: string }).message;
    };
    expect(await message('name', 'Toe ring', '')).toBeTruthy();
    expect(await message('code', product.code, taken.code.toLowerCase())).toContain('code');
    expect(await message('categoryId', f.categoryId, NOWHERE)).toBeTruthy();
    expect(await message('lowStockLimit', null, -1)).toBeTruthy();
    expect(await message('occasionIds', [], [NOWHERE])).toBeTruthy();
    const [closed] = await db.insert(categories).values({ name: f.next(), slug: `${f.next()}-${Date.now()}`, isActive: false }).returning();
    expect(await message('categoryId', f.categoryId, closed!.id)).toBeTruthy();
    // Silver that this way of pricing does not use would be dropped, so it is refused, not "saved".
    expect(await message('silver', { purity: '925', finish: 'plain' }, { silverCategoryId: f.silverId })).toBeTruthy();
    expect((await f.product(product.id)).version).toBe(1);
    await db.delete(categories).where(eq(categories.id, closed!.id));
  });

  it.each<[string, () => unknown]>([
    ['tracking', () => 'count'],
    ['method', () => 'calculator'],
    ['sizeListId', async () => (await db.insert(sizeLists).values({ name: f.next() }).returning())[0]!.id],
    ['lineOverrides', () => [{ kind: 'remove', id: 'design' }]],
    ['purity', () => '80'],
    ['finish', () => 'oxidised'],
    ['silverCategoryId', () => f.silverId],
    ['state', () => 'published'],
    ['toString', () => 'x'],
    ['__proto__', () => 'x'],
  ])('refuses the field %s, also with a value that would be valid', async (field, value) => {
    const product = await f.make(field === 'silverCategoryId' || field === 'lineOverrides' ? f.calculator() : f.draft());
    const before = await f.product(product.id);
    const stored = (before as unknown as Record<string, unknown>)[field] ?? null;
    expect(await save(f.owner, product.id, field as FieldSave['field'], stored, await value())).toMatchObject({ status: 'refused' });
    expect(await f.product(product.id)).toEqual(before);
  });

  it('refuses a request with something missing or misshapen, rather than clearing the field', async () => {
    const product = await f.make(f.draft({ description: 'Plain.' }));
    const input = { person: f.owner.id, productId: product.id, field: 'description' as const, base: 'Plain.', value: 'New', token: crypto.randomUUID(), seenVersion: 1 };
    for (const bad of [
      { value: undefined },
      { base: undefined },
      { token: 'again' },
      { productId: 'x' },
      { productId: NOWHERE },
      { seenVersion: 1.5 },
      { seenVersion: undefined as never },
    ]) {
      expect(await saveProductField(f.owner, { ...input, ...bad })).toMatchObject({ status: 'refused' });
    }
    expect(await saveProductField(f.owner, null as never)).toMatchObject({ status: 'refused' });
    expect((await f.product(product.id)).description).toBe('Plain.');
  });

  it('checks the person as they are now', async () => {
    const product = await f.make();
    const gone = await f.addPerson('manager');
    await db.update(users).set({ active: false }).where(eq(users.id, gone.id));
    expect(await save(gone, product.id, 'name', 'Toe ring', 'Mine')).toMatchObject({ status: 'refused' });
  });
});

/** The silver categories made by `otherSilver`, removed at the end: other files need an empty table. */
const others: string[] = [];

/** Another silver category, with a charge of its own name. */
async function otherSilver(lines = [{ id: 'other', name: 'Other charge', basis: 'fixed' as const, value: 100, customerVisible: true }]) {
  const [row] = await db
    .insert(silverCategories)
    .values({ name: f.next(), ratePaisePerGram: 9000, purity: '60', finish: 'plain', lines })
    .returning();
  others.push(row!.id);
  return row!.id;
}

describe('what else changed', () => {
  it.each<[string, (id: string, version: number) => Promise<unknown>]>([
    ['sizes', async (id, version) => ok(await saveSizes(f.manager, { productId: id, expectedVersion: version, sizes: [{ sizeValueId: null }] }))],
    ['photos', async (id, version) => {
      await addPhotoRow(id);
      const [photo] = await db.select().from(catalogPhotos).where(eq(catalogPhotos.productId, id));
      ok(await setPhotoAlt(f.manager, { photoId: photo!.id, expectedVersion: version, alt: 'A ring' }, { db, storage: null }));
    }],
    ['setup', async (id, version) => {
      const current = f.draft({ tracking: 'count', name: 'Ring' });
      ok(await updateProduct(f.manager, { ...current, code: (await f.product(id)).code, id, expectedVersion: version }));
    }],
    ['state', async (id, version) => {
      ok(await archiveProduct(f.manager, { id, expectedVersion: version }));
      ok(await restoreProduct(f.manager, { id, expectedVersion: version + 1 }));
    }],
  ])('says another person changed the %s', async (what, change) => {
    const product = await f.make(f.draft({ name: 'Ring' }));
    await change(product.id, product.expectedVersion);
    const answer = await save(f.owner, product.id, 'packageNote', null, 'Box', { seenVersion: product.expectedVersion });
    expect(answer).toMatchObject({ status: 'saved', elsewhere: [{ what, by: f.manager.name, at: expect.any(String) as string }] });
    expect(answer).not.toHaveProperty('unexplained');
  });

  it('says another person changed the charges', async () => {
    const product = await f.make(f.calculator());
    ok(await updateProduct(f.manager, { ...product, lineOverrides: [{ kind: 'remove', id: 'design' }] }));
    const answer = await save(f.owner, product.id, 'packageNote', null, 'Box', { seenVersion: product.expectedVersion });
    expect(answer).toMatchObject({ status: 'saved', elsewhere: [{ what: 'charges', by: f.manager.name }] });
  });

  it('reports pieces added, and an unpublish by someone else', async () => {
    const live = await published();
    ok(await unpublishProduct(f.manager, { id: live.product.id, expectedVersion: live.version }));
    expect(await save(f.editor, live.product.id, 'packageNote', null, 'Box', { seenVersion: live.version })).toMatchObject({
      status: 'saved',
      elsewhere: [{ what: 'state', by: f.manager.name }],
    });
    const byPiece = await f.make(f.draft({ tracking: 'piece' }));
    const sized = ok(await saveSizes(f.owner, { productId: byPiece.id, expectedVersion: byPiece.expectedVersion, sizes: [{ sizeValueId: null }] }));
    const [size] = await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, byPiece.id));
    ok(await addPieces(f.manager, { productId: byPiece.id, expectedVersion: sized.version, sizeId: size!.id, count: 1 }));
    expect(await save(f.owner, byPiece.id, 'packageNote', null, 'Box', { seenVersion: sized.version })).toMatchObject({
      status: 'saved',
      elsewhere: [{ what: 'pieces', by: f.manager.name }],
    });
  });

  it('reports the person’s own changes as theirs, and says when History cannot explain a version', async () => {
    const live = await published();
    ok(await unpublishProduct(f.owner, { id: live.product.id, expectedVersion: live.version }));
    const own = await save(f.owner, live.product.id, 'packageNote', null, 'Box', { seenVersion: live.version });
    expect(own).toMatchObject({ status: 'saved', others: [], elsewhere: [{ what: 'state', mine: true, version: live.version + 1 }] });
    expect(own).not.toHaveProperty('unexplained');
    // Nor is the save being made ever among them.
    expect(own).not.toHaveProperty('wrote', false);
    expect((own as { elsewhere: unknown[] }).elsewhere).toHaveLength(1);
    const before = await f.product(live.product.id);
    await db.update(catalogProducts).set({ version: before.version + 1 }).where(eq(catalogProducts.id, live.product.id));
    expect(await save(f.owner, live.product.id, 'packageNote', 'Box', 'Bag', { seenVersion: before.version })).toMatchObject({
      status: 'saved',
      unexplained: true,
    });
  });

  it('marks only the person’s own, gives the same answer again, and says whether it wrote', async () => {
    const product = await f.make(f.draft({ name: 'Ring' }));
    const seenVersion = product.expectedVersion;
    ok(await updateProduct(f.owner, { ...product, description: 'Mine, from my laptop.' }));
    const token = crypto.randomUUID();
    const first = await save(f.owner, product.id, 'packageNote', null, 'Box', { seenVersion, token });
    expect(first).toMatchObject({ status: 'saved', wrote: true, others: [{ field: 'description', mine: true, version: seenVersion + 1 }] });
    expect(await save(f.owner, product.id, 'packageNote', null, 'Box', { seenVersion, token })).toEqual(first);
    const again = await save(f.manager, product.id, 'packageNote', 'Box', 'Box', { seenVersion });
    expect(again).not.toHaveProperty('wrote');
    expect((again as { others: object[] }).others.every((other) => !('mine' in other))).toBe(true);
  });

  it('keeps a size table this page has not seen from being saved over, after the person’s own change elsewhere', async () => {
    const product = await f.make(f.draft({ name: 'Ring', tracking: 'count' }));
    const read = ok(await getProduct(f.owner, product.id)).product;
    const engine = createSaveEngine({
      productId: product.id,
      person: f.owner.id,
      space: 'real',
      version: read.version,
      values: fieldValues(read),
      send: (input) => saveProductField(f.owner, input),
      store: createKeptStore({ factory: null, person: f.owner.id }),
      now: Date.now,
      wait: (ms, run) => {
        const timer = setTimeout(run, ms);
        return () => clearTimeout(timer);
      },
      token: () => crypto.randomUUID(),
      online: { get: () => true, subscribe: () => () => {} },
      identity: { get: () => null, subscribe: () => () => {} },
    });
    const stop = engine.start();
    await new Promise((done) => setTimeout(done, 0));
    // The same person, on another device.
    ok(await saveSizes(f.owner, { productId: product.id, expectedVersion: read.version, sizes: [{ sizeValueId: null }] }));
    engine.set('name', 'Ring, wide', { now: true });
    await engine.idle();
    stop();
    expect(await f.product(product.id)).toMatchObject({ name: 'Ring, wide' });
    expect(engine.page()).toMatchObject({ unsaved: 0, outOfDate: true, actionVersion: read.version });
    const stale = await saveSizes(f.owner, { productId: product.id, expectedVersion: engine.page().actionVersion, sizes: [] });
    expect(stale).toMatchObject({ ok: false, reason: 'stale' });
  });

  it('gives back the value as kept, and every other field the save changed', async () => {
    const product = await f.make(f.calculator({ shownFields: { weight: true, perPair: false, breakdownLineIds: ['design'] } }));
    expect(await save(f.owner, product.id, 'name', 'Kada', '  Kada wide ')).toMatchObject({ status: 'saved', stored: { name: 'Kada wide' } });
    const other = await otherSilver();
    const answer = await save(f.owner, product.id, 'silver', { silverCategoryId: f.silverId }, { silverCategoryId: other });
    expect((answer as { stored: unknown }).stored).toEqual({
      silver: { silverCategoryId: other },
      shownFields: { weight: true, perPair: false, breakdownLineIds: [] },
    });
  });
});

describe('a conflict with oneself', () => {
  it('says the stored value is the person’s own', async () => {
    const product = await f.make(f.draft({ name: 'Ring' }));
    await save(f.owner, product.id, 'name', 'Ring', 'First');
    expect(await save(f.owner, product.id, 'name', 'Ring', 'Second')).toMatchObject({ status: 'conflict', theirs: 'First', mine: true });
    expect(await save(f.manager, product.id, 'name', 'Ring', 'Second')).toMatchObject({ status: 'conflict', mine: false });
  });
});

describe('the silver field', () => {
  const plain = { purity: '92.5', finish: 'plain' };
  const dark = { purity: '60', finish: 'oxidised' };

  it('sets purity and finish together, with one History entry, and tells others of it', async () => {
    const product = await f.make(f.draft(plain as Partial<ProductDraft>));
    const before = await saves(product.id);
    const stored = await f.product(product.id);
    const base = { purity: stored.purity, finish: stored.finish };
    const answer = await save(f.owner, product.id, 'silver', base, dark);
    expect(answer).toMatchObject({ status: 'saved', stored: { silver: dark } });
    expect(await f.product(product.id)).toMatchObject(dark);
    expect(await saves(product.id)).toBe(before + 1);
    expect(await save(f.manager, product.id, 'packageNote', null, 'Box', { seenVersion: stored.version })).toMatchObject({
      others: [{ field: 'silver', by: f.owner.name }],
    });
    expect(await save(f.manager, product.id, 'silver', base, { purity: '80', finish: 'plain' })).toMatchObject({
      status: 'conflict',
      theirs: dark,
      mine: false,
      by: f.owner.name,
    });
  });

  it('refuses half a choice, or the silver of the other pricing method', async () => {
    const product = await f.make();
    for (const value of [{ purity: '60' }, { ...dark, silverCategoryId: f.silverId }, { silverCategoryId: f.silverId }, 'x', null]) {
      expect(await save(f.owner, product.id, 'silver', null, value)).toMatchObject({ status: 'refused' });
    }
    expect((await f.product(product.id)).version).toBe(1);
  });

  it('refuses an Editor a category that would drop charge changes, in the words of a full save', async () => {
    const product = await f.make(f.calculator({ lineOverrides: [{ kind: 'remove', id: 'design' }] }));
    const other = await otherSilver();
    const full = await updateProduct(f.editor, { ...product, silverCategoryId: other });
    expect(full).toMatchObject({ reason: 'charges_locked' });
    expect(await save(f.editor, product.id, 'silver', { silverCategoryId: f.silverId }, { silverCategoryId: other })).toEqual({
      status: 'refused',
      message: (full as { message: string }).message,
    });
  });
});

describe('another silver type, saved as a field', () => {
  const added: ChargeOverride = { kind: 'add', line: { id: 'stone', name: 'Stone setting', basis: 'fixed', value: 5000, customerVisible: true } };
  const changed: ChargeOverride = { kind: 'change', id: 'design', value: 45_000 };
  const cases = [
    ['a charge the product added', [added]],
    ['its own amount of a charge both types have', [changed]],
    ['its own amount of a charge the new type lacks', [changed]],
  ] as const;
  const pick = (who: 'owner' | 'manager' | 'editor') => f[who];
  async function made(name: string, own: ChargeOverride[]) {
    const product = await f.make(f.calculator({ lineOverrides: own }));
    const other = await otherSilver(
      name.includes('both types') ? [{ id: 'design', name: 'Design charge', basis: 'fixed', value: 100, customerVisible: true }] : undefined,
    );
    return { product, other };
  }
  const change = (who: Viewer, id: string, to: string) =>
    save(who, id, 'silver', { silverCategoryId: f.silverId }, { silverCategoryId: to });

  describe.each(cases)('with %s', (name, own) => {
    it.each(['owner', 'manager'] as const)('removes it for the %s, records it, and asks the page to load again', async (who) => {
      const { product, other } = await made(name, [...own]);
      expect(await change(pick(who), product.id, other)).toMatchObject({ status: 'saved', reload: true });
      expect(await f.product(product.id)).toMatchObject({ silverCategoryId: other, lineOverrides: [] });
      const entry = (await f.audit(product.id)).filter((row) => row.action === 'product.saved').at(-1)!;
      const details = entry.details as { from: string; to: string };
      expect((JSON.parse(details.from) as { lineOverrides: unknown }).lineOverrides).toEqual(own);
      expect((JSON.parse(details.to) as { lineOverrides: unknown }).lineOverrides).toEqual([]);
    });

    it('is refused to an Editor, and nothing changes', async () => {
      const { product, other } = await made(name, [...own]);
      expect(await change(f.editor, product.id, other)).toMatchObject({ status: 'refused' });
      expect(await f.product(product.id)).toMatchObject({ silverCategoryId: f.silverId, lineOverrides: own, version: product.expectedVersion });
    });
  });

  it('drops nothing when it is the type the product already has', async () => {
    const { product } = await made('added', [added]);
    const answer = await change(f.owner, product.id, f.silverId);
    expect(answer).toMatchObject({ status: 'saved', version: product.expectedVersion });
    expect(answer).not.toHaveProperty('reload');
    expect(await f.product(product.id)).toMatchObject({ lineOverrides: [added] });
  });

  it('asks for no reload when there were no charges of its own to remove', async () => {
    const { product, other } = await made('added', []);
    expect(await change(f.owner, product.id, other)).not.toHaveProperty('reload');
  });
});

describe('fieldValues', () => {
  it.each(['calculator', 'piece_rate'] as const)('is taken back as the value each field started from, priced by %s', async (method) => {
    const [occasion] = await db.insert(occasions).values({ name: f.next() }).returning();
    const [style] = await db.insert(styles).values({ name: f.next() }).returning();
    const [category] = await db.insert(categories).values({ name: f.next(), slug: `${f.next()}-${Date.now()}` }).returning();
    const calculator = method === 'calculator';
    const made = await f.make(
      calculator
        ? f.calculator({ description: ' Plain. ', occasionIds: [occasion!.id], shownFields: { weight: true, perPair: false, breakdownLineIds: ['design'] } })
        : f.draft({ description: ' Plain. ', occasionIds: [occasion!.id], lowStockLimit: 3 }),
    );
    // As a page hands them to the browser.
    const values = JSON.parse(JSON.stringify(fieldValues(ok(await getProduct(f.owner, made.id)).product))) as Record<FieldName, unknown>;
    expect(values.silver).toEqual(calculator ? { silverCategoryId: f.silverId } : { purity: '92.5', finish: 'plain' });
    const changes: Partial<Record<FieldName, unknown>> = {
      // Before the silver, which changes what can be shown.
      shownFields: { weight: true, perPair: true, breakdownLineIds: [] },
      name: 'New name',
      code: f.next().toUpperCase(),
      categoryId: category!.id,
      silver: calculator ? { silverCategoryId: await otherSilver() } : { purity: '60', finish: 'oxidised' },
      ...(calculator ? {} : { purityVerified: true }),
      description: 'Wider.',
      careInstructions: 'Keep dry.',
      returnEligibility: 'Seven days.',
      dimensions: '2 cm',
      shippingWeightCentigrams: 500,
      packageNote: 'Box',
      searchTitle: 'Band',
      searchDescription: 'A band.',
      soldAsPair: true,
      lowStockLimit: 7,
      occasionIds: [],
      styleIds: [style!.id],
    };
    for (const [name, value] of Object.entries(changes) as [FieldName, unknown][]) {
      const answer = await save(f.owner, made.id, name, values[name], value);
      expect([name, answer.status]).toEqual([name, 'saved']);
    }
    // Every field that can be saved was tried.
    expect(Object.keys(values).filter((name) => !(name in changes))).toEqual(calculator ? ['purityVerified'] : []);
  });
});

describe('the low-stock limit', () => {
  it('is at most 100000 however it is saved, and an older larger one can still be read and worked beside', async () => {
    expect(await createProduct(f.owner, f.draft({ lowStockLimit: 100_001 }))).toMatchObject({ reason: 'invalid_limit' });
    const product = await f.make(f.draft({ lowStockLimit: 100_000 }));
    expect(await save(f.owner, product.id, 'lowStockLimit', 100_000, 100_001)).toMatchObject({ status: 'refused' });
    await db.update(catalogProducts).set({ lowStockLimit: 200_000 }).where(eq(catalogProducts.id, product.id));
    expect(await save(f.owner, product.id, 'packageNote', null, 'Box')).toMatchObject({ status: 'saved' });
    expect((await f.product(product.id)).lowStockLimit).toBe(200_000);
    expect(await save(f.owner, product.id, 'lowStockLimit', 200_000, 100_000)).toMatchObject({ status: 'saved' });
  });
});

describe('a save that cannot be read', () => {
  it('is refused for a version the product has not reached, or a value that cannot be compared', async () => {
    const product = await f.make(f.draft({ name: 'Ring' }));
    expect(await save(f.owner, product.id, 'name', 'Ring', 'Mine', { seenVersion: 2 })).toMatchObject({ status: 'refused' });
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    for (const [base, value] of [['Ring', 1n], [1n, 'Mine'], ['Ring', loop], ['Ring', () => 'x']]) {
      expect(await save(f.owner, product.id, 'name', base, value)).toMatchObject({ status: 'refused' });
    }
    expect((await f.product(product.id)).name).toBe('Ring');
  });
});

describe('lists and two people at once', () => {
  it('treats tags and shown charges in another order as equal', async () => {
    const made = await db.insert(occasions).values([{ name: f.next() }, { name: f.next() }]).returning();
    const [first, second] = made.map((row) => row.id).sort();
    const product = await f.make(f.draft({ occasionIds: [first!, second!] }));
    const before = await f.product(product.id);
    expect(await save(f.owner, product.id, 'occasionIds', [], [second, first])).toMatchObject({ status: 'saved', version: before.version });
    expect(await save(f.owner, product.id, 'occasionIds', [second, first], [first])).toMatchObject({ status: 'saved', version: before.version + 1 });
    const polish = { id: 'polish', name: 'Polish', basis: 'fixed' as const, value: 100, customerVisible: true };
    const calc = await f.make(
      f.calculator({ lineOverrides: [{ kind: 'add', line: polish }], shownFields: { weight: false, perPair: false, breakdownLineIds: ['polish', 'design'] } }),
    );
    const shown = (await f.product(calc.id)).shownFields;
    const turned = { ...shown, breakdownLineIds: [...shown.breakdownLineIds].reverse() };
    expect(shown.breakdownLineIds).toHaveLength(2);
    expect(await save(f.owner, calc.id, 'shownFields', turned, turned)).toMatchObject({ status: 'saved', version: calc.expectedVersion });
  });

  it('gives one of two different values saved at the same moment, and a conflict to the other', async () => {
    const product = await f.make(f.draft({ name: 'Ring' }));
    const at = { seenVersion: product.expectedVersion };
    const answers = await Promise.all([
      save(f.owner, product.id, 'name', 'Ring', 'One', at),
      save(f.manager, product.id, 'name', 'Ring', 'Two', at),
    ]);
    expect(answers.map((answer) => answer.status).sort()).toEqual(['conflict', 'saved']);
    const winner = answers[0].status === 'saved' ? 'One' : 'Two';
    expect((await f.product(product.id)).name).toBe(winner);
    expect(answers.find((answer) => answer.status === 'conflict')).toMatchObject({ theirs: winner });
  });

  it('answers moved to a draft page when an Undo has put the product back on the shop', async () => {
    const { product } = await ready();
    const { version } = ok(await publishProduct(f.owner, { id: product.id, expectedVersion: product.expectedVersion }));
    ok(await undoArchive(f.manager, await archive(product.id, version)));
    expect(await save(f.editor, product.id, 'name', 'Toe ring', 'Mine', { seenVersion: product.expectedVersion })).toEqual({
      status: 'moved',
      state: 'published',
      by: f.manager.name,
      at: expect.any(String) as string,
    });
  });
});

describe('a page left open on a shared phone', () => {
  it('saves nothing under another person’s sign-in: no History, and the token stays free', async () => {
    const product = await f.make(f.draft({ name: 'Ring' }));
    const token = crypto.randomUUID();
    const open = { token, seenVersion: product.expectedVersion, person: f.owner.id };
    expect(await save(f.manager, product.id, 'name', 'Ring', 'Mine', open)).toEqual({ status: 'other_person' });
    expect(await f.product(product.id)).toMatchObject({ name: 'Ring', version: product.expectedVersion });
    expect(await saves(product.id)).toBe(1);
    expect(await db.select().from(adminOnce).where(eq(adminOnce.token, token))).toEqual([]);
    expect(await save(f.owner, product.id, 'name', 'Ring', 'Mine', open)).toMatchObject({ status: 'saved' });
    // Nor is the first person's kept answer given to the second.
    expect(await save(f.manager, product.id, 'name', 'Ring', 'Mine', open)).toEqual({ status: 'other_person' });
  });

  it('gives no rights to an id that was made up or borrowed', async () => {
    const live = await published();
    for (const who of [f.editor, f.support]) {
      for (const person of [f.owner.id, NOWHERE]) {
        expect(await save(who, live.product.id, 'name', 'Toe ring', 'Mine', { person })).toEqual({ status: 'other_person' });
      }
    }
    expect(await save(f.editor, live.product.id, 'name', 'Toe ring', 'Mine')).toMatchObject({ status: 'refused' });
    expect((await f.product(live.product.id)).name).toBe('Toe ring');
  });

  it.each([undefined, null, '', 'me', 7, {}])('refuses the person %j', async (person) => {
    const product = await f.make();
    expect(await save(f.owner, product.id, 'name', 'Toe ring', 'Mine', { person: person as never })).toMatchObject({ status: 'refused' });
    expect((await f.product(product.id)).name).toBe('Toe ring');
  });
});

describe('the person’s own publishing', () => {
  it('does not stop their own save from a page opened before it', async () => {
    const { product } = await ready();
    ok(await publishProduct(f.owner, { id: product.id, expectedVersion: product.expectedVersion }));
    const old = { seenVersion: product.expectedVersion };
    expect(await save(f.owner, product.id, 'name', 'Toe ring', 'Mine', old)).toMatchObject({ status: 'saved', elsewhere: [{ what: 'state', mine: true }] });
    // Somebody else's page from then is still told.
    expect(await save(f.manager, product.id, 'packageNote', null, 'Box', old)).toMatchObject({ status: 'moved', by: f.owner.name });
  });

  it('still refuses someone who may no longer change a live product', async () => {
    const person = await f.addPerson('manager');
    const { product } = await ready();
    ok(await publishProduct(person, { id: product.id, expectedVersion: product.expectedVersion }));
    await db.update(users).set({ role: 'catalog_editor' }).where(eq(users.id, person.id));
    const answer = await save(person, product.id, 'name', 'Toe ring', 'Mine', { seenVersion: product.expectedVersion });
    expect(answer).toMatchObject({ status: 'refused' });
    expect((await f.product(product.id)).name).toBe('Toe ring');
  });

  it('keeps an archived product moved, whoever archived it', async () => {
    const product = await f.make();
    ok(await archiveProduct(f.owner, { id: product.id, expectedVersion: product.expectedVersion }));
    expect(await save(f.owner, product.id, 'name', 'Toe ring', 'Mine', { seenVersion: product.expectedVersion })).toMatchObject({
      status: 'moved',
      state: 'archived',
    });
  });
});

/** Archives as `who`, then says what an Undo needs. */
async function archive(id: string, expectedVersion: number, who = f.owner) {
  const gone = ok(await archiveProduct(who, { id, expectedVersion }));
  return { id, expectedVersion: gone.version };
}
const archivedSince = (id: string, seconds: number) =>
  db
    .update(catalogProducts)
    .set({ archivedAt: sql`clock_timestamp() - make_interval(secs => ${seconds})` })
    .where(eq(catalogProducts.id, id));
const publishedAt = async (id: string) => (await f.product(id)).publishedAt;
const where = async (id: string) => {
  const { state, archivedFrom, archivedAt, publishedBy } = await f.product(id);
  return { state, archivedFrom, archivedAt, publishedBy };
};
const out = { archivedFrom: null, archivedAt: null };

describe('archive and Undo', () => {
  it('records what the product was and when, and forgets it on an ordinary restore, which gives a draft', async () => {
    const live = await published();
    const target = await archive(live.product.id, live.version);
    expect(await where(target.id)).toMatchObject({ state: 'archived', archivedFrom: 'published', archivedAt: expect.any(Date) as Date });
    ok(await restoreProduct(f.owner, target));
    expect(await where(target.id)).toEqual({ state: 'draft', publishedBy: null, ...out });
    expect(await publishedAt(target.id)).toBeNull();
  });

  it('keeps who published it and when while archived, and Undo gives that date back', async () => {
    const live = await published();
    const id = live.product.id;
    await db.update(catalogProducts).set({ publishedAt: new Date('2026-01-02T03:04:05Z') }).where(eq(catalogProducts.id, id));
    const target = await archive(id, live.version, f.manager);
    expect(await f.product(id)).toMatchObject({ publishedAt: new Date('2026-01-02T03:04:05Z'), publishedBy: f.owner.id });
    ok(await undoArchive(f.manager, target));
    expect(await f.product(id)).toMatchObject({ state: 'published', publishedAt: new Date('2026-01-02T03:04:05Z'), publishedBy: f.owner.id });
  });

  it('does not count an archived product as published in the guide', async () => {
    await db.update(catalogProducts).set({ state: 'draft', publishedAt: null }).where(eq(catalogProducts.state, 'published'));
    const live = await published();
    const done = async () => {
      const answer = ok(await readGuide(f.owner, { db }));
      return answer.guide.publishDone;
    };
    expect(await done()).toBe(true);
    await archive(live.product.id, live.version);
    expect(await done()).toBe(false);
  });

  it('says how many waiting prices and offers archiving set aside', async () => {
    const live = await published();
    await f.pendingRequest('size_price', live.size.id);
    await db.insert(changeRequests).values(
      [
        { targetType: 'product_offer' as const, targetId: live.product.id },
        { targetType: 'size_offer' as const, targetId: live.size.id },
      ].map((target) => ({ ...target, baseVersion: 0, after: {}, requestedBy: f.manager.id })),
    );
    const target = { id: live.product.id, expectedVersion: live.version };
    expect(ok(await archiveProduct(f.owner, target))).toMatchObject({ setAside: { prices: 1, offers: 2 } });
    const plain = await f.make();
    expect(ok(await archiveProduct(f.owner, { id: plain.id, expectedVersion: 1 }))).toMatchObject({ setAside: { prices: 0, offers: 0 } });
  });

  it('puts a live product back live within 60 seconds, and a draft back as a draft', async () => {
    const live = await published();
    const target = await archive(live.product.id, live.version);
    await archivedSince(target.id, 55);
    expect(ok(await undoArchive(f.manager, target))).toEqual({
      ok: true,
      id: target.id,
      version: target.expectedVersion + 1,
      state: 'published',
    });
    expect(await where(target.id)).toEqual({ state: 'published', publishedBy: f.owner.id, ...out });
    expect((await f.audit(target.id)).at(-1)).toMatchObject({
      action: 'product.restored',
      details: { previousState: 'archived', state: 'published', version: target.expectedVersion + 1 },
    });

    const draft = await ready();
    const other = await archive(draft.product.id, draft.product.expectedVersion);
    expect(ok(await undoArchive(f.owner, other))).toMatchObject({ state: 'draft' });
    expect(await where(other.id)).toEqual({ state: 'draft', publishedBy: null, ...out });
  });

  it.each<[string, (id: string) => Promise<unknown>]>([
    ['something publishing needs is gone', (id) => db.delete(catalogPhotos).where(eq(catalogPhotos.productId, id))],
    ['its shop category is deactivated', async (id) => {
      const [closed] = await db.insert(categories).values({ name: f.next(), slug: `${f.next()}-${Date.now()}`, isActive: false }).returning();
      await db.update(catalogProducts).set({ categoryId: closed!.id }).where(eq(catalogProducts.id, id));
    }],
  ])('brings it back as a draft when %s', async (_, spoil) => {
    const live = await published();
    const target = await archive(live.product.id, live.version);
    await spoil(target.id);
    expect(ok(await undoArchive(f.owner, target))).toMatchObject({ state: 'draft', whyNotLive: expect.stringMatching(/publish/i) as string });
    expect(await where(target.id)).toEqual({ state: 'draft', publishedBy: null, ...out });
    expect(await publishedAt(target.id)).toBeNull();
  });

  it('brings it back as a draft when it holds a sample photo on the live site', async () => {
    const live = await published();
    const target = await archive(live.product.id, live.version);
    await db.update(catalogPhotos).set({ sample: true }).where(eq(catalogPhotos.productId, target.id));
    expect(ok(await undoArchive(f.owner, target, { db, production: true }))).toMatchObject({ state: 'draft' });
  });

  it('says why when a switched-off silver category keeps it from going live', async () => {
    const other = await otherSilver([]);
    const live = await published({ method: 'calculator', silverCategoryId: other, purity: null, finish: null });
    const target = await archive(live.product.id, live.version);
    await db.update(silverCategories).set({ active: false }).where(eq(silverCategories.id, other));
    expect(ok(await undoArchive(f.owner, target))).toMatchObject({ state: 'draft', whyNotLive: PUBLISH_SILVER_DEACTIVATED });
  });

  it('is refused after 60 seconds, for another version, and for what was not archived', async () => {
    const live = await published();
    const target = await archive(live.product.id, live.version);
    expect(await undoArchive(f.owner, { ...target, expectedVersion: target.expectedVersion - 1 })).toMatchObject({ reason: 'stale' });
    await archivedSince(target.id, 61);
    expect(await undoArchive(f.owner, target)).toMatchObject({ ok: false, reason: 'undo_expired' });
    expect(await where(target.id)).toMatchObject({ state: 'archived', archivedFrom: 'published' });
    // Archived before this was recorded.
    await db.update(catalogProducts).set(out).where(eq(catalogProducts.id, target.id));
    expect(await undoArchive(f.owner, target)).toMatchObject({ reason: 'undo_expired' });
    const product = await f.make();
    expect(await undoArchive(f.owner, { id: product.id, expectedVersion: 1 })).toMatchObject({ reason: 'nothing_changed' });
    expect(await undoArchive(f.owner, { id: NOWHERE, expectedVersion: 1 })).toMatchObject({ reason: 'not_found' });
    expect(await undoArchive(f.owner, null as never)).toMatchObject({ reason: 'invalid_details' });
  });

  it('leaves set-aside prices and offers set aside', async () => {
    const live = await published();
    const price = await f.pendingRequest('size_price', live.size.id);
    const [offer] = await db
      .insert(changeRequests)
      .values({ targetType: 'product_offer', targetId: live.product.id, baseVersion: 0, after: {}, requestedBy: f.manager.id })
      .returning();
    ok(await undoArchive(f.manager, await archive(live.product.id, live.version, f.manager)));
    expect((await f.request(price)).status).toBe('superseded');
    expect((await f.request(offer!.id)).status).toBe('superseded');
    expect((await f.size(live.size.id)).priceFinalPaise).toBe(priceColumns.priceFinalPaise);
  });

  it.each([
    ['owner', true],
    ['manager', true],
    ['editor', false],
    ['support', false],
  ] as const)('is for those who may publish: %s %s', async (person, allowed) => {
    const live = await published();
    const target = await archive(live.product.id, live.version);
    const answer = await undoArchive(f[person], target);
    expect(answer).toMatchObject(allowed ? { ok: true, state: 'published' } : { ok: false, reason: 'forbidden' });
    expect((await where(target.id)).state).toBe(allowed ? 'published' : 'archived');
    if (!allowed) expect(await undoArchive({ ...f[person], role: 'owner' }, target)).toMatchObject({ reason: 'forbidden' });
  });
});

describe('copy', () => {
  it('makes one copy for two calls with one token, together or later', async () => {
    const product = await f.make(f.draft({ name: 'Ring' }));
    const count = async () => db.$count(catalogProducts);
    const before = await count();
    const token = crypto.randomUUID();
    const [first, second] = await Promise.all([copyProduct(f.editor, product.id, token), copyProduct(f.editor, product.id, token)]);
    expect(second).toEqual(first);
    expect(await copyProduct(f.editor, product.id, token)).toEqual(first);
    expect(await count()).toBe(before + 1);
    expect(await f.audit(ok(first).id)).toHaveLength(1);
    // Another tap on purpose has its own token.
    expect(ok(await copyProduct(f.editor, product.id, crypto.randomUUID())).id).not.toBe(ok(first).id);
    // A token is for one product and one person.
    const other = await f.make();
    expect(await copyProduct(f.editor, other.id, token)).toMatchObject({ reason: 'invalid_details' });
    expect(await copyProduct(f.owner, product.id, token)).toMatchObject({ reason: 'invalid_details' });
    expect(await copyProduct(f.owner, product.id, 'again')).toMatchObject({ reason: 'invalid_details' });
  });
});
