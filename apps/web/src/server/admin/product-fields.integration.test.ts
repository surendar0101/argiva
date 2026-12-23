// Field saves (product-fields.ts), Undo of Archive and one copy per tap (products.ts). Runs against
// the throwaway Postgres (pnpm test:integration).
import { adminOnce, catalogPhotos, catalogProducts, categories, changeRequests, users } from '@argiva/db';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, NOWHERE, ok, priceColumns } from '../../../test/catalog-fixtures';
import type { Viewer } from '../auth/guard';
import type { ProductDraft } from './product-draft';
import { saveProductField, type FieldAnswer, type FieldSave } from './product-fields';
import { archiveProduct, copyProduct, restoreProduct, undoArchive, updateProduct } from './products';
import { publishProduct, unpublishProduct } from './publishing';

const f = catalogFixtures('fields');
beforeAll(() => f.setUp());
afterAll(async () => {
  await db.delete(adminOnce);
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
  return saveProductField(who, { productId, field, base, value, token: crypto.randomUUID(), seenVersion, ...over });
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
    expect(answer).toEqual({ status: 'conflict', theirs: 'Theirs', by: f.manager.name, at: expect.any(String) as string });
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
    const input = { productId: product.id, field: 'name' as const, base: 'Ring', value: 'Once', token: crypto.randomUUID(), seenVersion: 1 };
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
      saveProductField(f.manager, input),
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
    expect(await message('silverCategoryId', null, f.silverId)).toBeTruthy();
    expect((await f.product(product.id)).version).toBe(1);
    await db.delete(categories).where(eq(categories.id, closed!.id));
  });

  it.each(['tracking', 'method', 'sizeListId', 'lineOverrides', 'state', 'toString', '__proto__'])('refuses the field %s', async (field) => {
    const product = await f.make();
    const before = await f.product(product.id);
    expect(await save(f.owner, product.id, field as FieldSave['field'], null, 'count')).toMatchObject({ status: 'refused' });
    expect(await f.product(product.id)).toEqual(before);
  });

  it('refuses a request with something missing or misshapen, rather than clearing the field', async () => {
    const product = await f.make(f.draft({ description: 'Plain.' }));
    const input = { productId: product.id, field: 'description' as const, base: 'Plain.', value: 'New', token: crypto.randomUUID(), seenVersion: 1 };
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
    expect(await where(target.id)).toEqual({ state: 'published', publishedBy: f.manager.id, ...out });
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
    expect(ok(await undoArchive(f.owner, target))).toMatchObject({ state: 'draft' });
    expect(await where(target.id)).toEqual({ state: 'draft', publishedBy: null, ...out });
  });

  it('brings it back as a draft when it holds a sample photo on the live site', async () => {
    const live = await published();
    const target = await archive(live.product.id, live.version);
    await db.update(catalogPhotos).set({ sample: true }).where(eq(catalogPhotos.productId, target.id));
    expect(ok(await undoArchive(f.owner, target, { db, production: true }))).toMatchObject({ state: 'draft' });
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
