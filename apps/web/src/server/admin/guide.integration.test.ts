// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
import { catalogPhotos, catalogPhotoUploads, catalogProducts, categories, changeRequests, closeDb, getDb, pricingSettings, silverCategories, silverRateHistory, users, type UserRole } from '@argiva/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Viewer } from '../auth/guard';
import { saveCategory, type CategoryDraft } from './categories';
import { readGuide, setGuideDismissed } from './guide';
import { saveSettings } from './settings';

const db = getDb();
let counter = 0;

async function addPerson(role: UserRole, options: { active?: boolean; mustChangePassword?: boolean } = {}): Promise<Viewer> {
  const [user] = await db
    .insert(users)
    .values({
      email: `guide-${role}-${++counter}-${Date.now()}@example.test`,
      name: `Guide ${role}`,
      role,
      active: options.active ?? true,
      mustChangePassword: options.mustChangePassword ?? false,
    })
    .returning();
  return { id: user!.id, name: user!.name, email: user!.email, role: role as Viewer['role'] };
}

const category = (): CategoryDraft => ({
  name: `Guide category ${++counter}`,
  ratePaisePerGram: 10000,
  purity: '92.5',
  purityVerified: false,
  finish: 'plain',
  lines: [],
  active: true,
});

const dismissedAt = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0]!.guideDismissedAt;
const read = async (viewer: Viewer) => {
  const answer = await readGuide(viewer);
  if (!answer.ok) throw new Error(answer.reason);
  return answer.guide;
};

beforeEach(async () => {
  await db.delete(changeRequests);
  await db.delete(silverRateHistory);
  await db.delete(silverCategories);
  await db.delete(pricingSettings);
  await db.delete(catalogPhotoUploads);
  await db.delete(catalogPhotos);
  await db.delete(catalogProducts);
});

afterAll(async () => {
  await closeDb();
});

describe('what the guide ticks', () => {
  it('for an Owner: a silver category exists, and settings (with rounding) have been saved', async () => {
    const owner = await addPerson('owner');
    expect(await read(owner)).toEqual({ role: 'owner', dismissed: false, categoryDone: false, roundingDone: false, productDone: false, photoDone: false, publishDone: false });
    expect((await saveCategory(owner, category())).ok).toBe(true);
    expect(await read(owner)).toMatchObject({ categoryDone: true, roundingDone: false });
    const saved = await saveSettings(owner, {
      rounding: { stepPaise: 100, mode: 'nearest' },
      gst: { enabled: false, rateBasisPoints: 300 },
      gstNumber: null,
      expectedVersion: 0,
    });
    expect(saved.ok).toBe(true);
    expect(await read(owner)).toMatchObject({ categoryDone: true, roundingDone: true });
  });

  it('for a Manager: only a category they sent for approval themselves; no rounding step', async () => {
    const owner = await addPerson('owner');
    const manager = await addPerson('manager');
    const other = await addPerson('manager');
    await saveCategory(owner, category());
    await saveCategory(other, category());
    expect(await read(manager)).toEqual({ role: 'manager', dismissed: false, categoryDone: false, roundingDone: null, productDone: false, photoDone: false, publishDone: false });
    await saveCategory(manager, category());
    expect(await read(manager)).toMatchObject({ categoryDone: true });
  });

  it('for a Catalog Editor: neither step', async () => {
    const editor = await addPerson('catalog_editor');
    expect(await read(editor)).toEqual({ role: 'catalog_editor', dismissed: false, categoryDone: null, roundingDone: null, productDone: false, photoDone: false, publishDone: null });
  });

  it('ticks the first product for everyone once any product has been entered', async () => {
    const editor = await addPerson('catalog_editor');
    const [category] = await db
      .insert(categories)
      .values({ name: 'Guide shop category', slug: `guide-test-${Date.now()}` })
      .returning();
    await db.insert(catalogProducts).values({
      name: `Guide product ${++counter}`,
      code: `GUIDE-${counter}`,
      categoryId: category!.id,
      tracking: 'count',
      method: 'piece_rate',
      purity: '92.5',
      purityVerified: false,
      finish: 'plain',
    });
    expect(await read(editor)).toMatchObject({ productDone: true });
    expect(await read(await addPerson('owner'))).toMatchObject({ productDone: true });
  });

  it('ticks photos once any product has a photo, and publishing once any product was published', async () => {
    const editor = await addPerson('catalog_editor');
    const owner = await addPerson('owner');
    const [category] = await db
      .insert(categories)
      .values({ name: 'Guide photo category', slug: `guide-photo-${Date.now()}` })
      .returning();
    const [product] = await db
      .insert(catalogProducts)
      .values({
        name: `Guide product ${++counter}`,
        code: `GUIDE-${counter}`,
        categoryId: category!.id,
        tracking: 'count',
        method: 'piece_rate',
        purity: '92.5',
        purityVerified: false,
        finish: 'plain',
      })
      .returning();
    expect(await read(editor)).toMatchObject({ photoDone: false, publishDone: null });
    expect(await read(owner)).toMatchObject({ photoDone: false, publishDone: false });
    await db.insert(catalogPhotos).values({
      productId: product!.id,
      position: 0,
      keyPrefix: `photos/${product!.id}/guide`,
      width: 400,
      height: 300,
      alt: 'Guide',
      createdBy: owner.id,
    });
    await db.update(catalogProducts).set({ state: 'published', publishedAt: new Date() }).where(eq(catalogProducts.id, product!.id));
    expect(await read(editor)).toMatchObject({ photoDone: true, publishDone: null });
    expect(await read(owner)).toMatchObject({ photoDone: true, publishDone: true });
  });

  it('goes by the stored role, not the one the caller claims', async () => {
    const editor = await addPerson('catalog_editor');
    expect(await read({ ...editor, role: 'owner' })).toMatchObject({ role: 'catalog_editor', categoryDone: null, roundingDone: null });
  });
});

describe('skipping and showing the guide again', () => {
  it.each(['owner', 'manager', 'catalog_editor'] as const)('works for a %s and changes only their own record', async (role) => {
    const me = await addPerson(role);
    const other = await addPerson(role);
    expect(await setGuideDismissed(me, true)).toEqual({ ok: true });
    const first = await dismissedAt(me.id);
    expect(first).toBeInstanceOf(Date);
    expect(await dismissedAt(other.id)).toBeNull();
    expect(await read(me)).toMatchObject({ dismissed: true });
    // Skipping twice keeps the first time.
    await setGuideDismissed(me, true);
    expect(await dismissedAt(me.id)).toEqual(first);
    await setGuideDismissed(other, true);
    expect(await setGuideDismissed(me, false)).toEqual({ ok: true });
    expect(await dismissedAt(me.id)).toBeNull();
    expect(await dismissedAt(other.id)).toBeInstanceOf(Date);
  });

  it.each([
    ['deactivated', { active: false }],
    ['waiting to change their password', { mustChangePassword: true }],
  ])('refuses someone %s', async (_what, options) => {
    const person = await addPerson('manager', options);
    expect(await setGuideDismissed(person, true)).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await dismissedAt(person.id)).toBeNull();
    expect(await readGuide(person)).toMatchObject({ ok: false, reason: 'forbidden' });
  });

  it('refuses a role with no admin access and a made-up person', async () => {
    const support = await addPerson('support');
    expect(await setGuideDismissed({ ...support, role: 'owner' }, true)).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await dismissedAt(support.id)).toBeNull();
    expect(await setGuideDismissed({ ...support, id: "1' or '1'='1" }, true)).toMatchObject({ ok: false, reason: 'forbidden' });
  });

  it('refuses anything but true or false', async () => {
    const owner = await addPerson('owner');
    expect(await setGuideDismissed(owner, 'yes' as unknown as boolean)).toMatchObject({ ok: false });
    expect(await dismissedAt(owner.id)).toBeNull();
  });
});
