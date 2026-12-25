// "Are the pieces different?" and how the price is set (setup-actions.ts), against the throwaway
// Postgres (pnpm test:integration). Only the sign-in gate and Next's refresh are stood in for.
import { adminOnce, silverCategories } from '@argiva/db';
import type { ChargeOverride } from '@argiva/pricing';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { catalogFixtures, db, priceColumns } from '../../../../../test/catalog-fixtures';
import type { Viewer } from '../../../../server/auth/guard';
import { saveSetupAction, type SetupChange } from './setup-actions';

const signedIn = vi.hoisted((): { viewer: unknown } => ({ viewer: null }));
vi.mock('../../../../server/admin/open-admin', () => ({
  openAdminSaveAs: () => Promise.resolve({ allowed: true, viewer: signedIn.viewer }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const f = catalogFixtures('setup');
beforeAll(() => f.setUp());
const others: string[] = [];
afterAll(async () => {
  await db.delete(adminOnce);
  await f.emptyCatalog();
  await db.delete(silverCategories).where(inArray(silverCategories.id, others));
  await f.tearDown();
});

/** Another silver type, with a charge of its own name. */
async function otherSilver() {
  const lines = [{ id: 'other', name: 'Other charge', basis: 'fixed' as const, value: 100, customerVisible: true }];
  const [row] = await db
    .insert(silverCategories)
    .values({ name: f.next(), ratePaisePerGram: 9000, purity: '60', finish: 'plain', lines })
    .returning();
  others.push(row!.id);
  return row!.id;
}

const as = (viewer: Viewer) => {
  signedIn.viewer = viewer;
};
/** A change as the signed-in person's page sends it. */
const setUpAs = (change: SetupChange) => saveSetupAction({ ...change, person: (signedIn.viewer as Viewer).id });

const own: ChargeOverride[] = [
  { kind: 'change', id: 'design', value: 45_000 },
  { kind: 'add', line: { id: 'stone', name: 'Stone setting', basis: 'fixed', value: 5000, customerVisible: true } },
];
const calculator = () => f.calculator({ tracking: 'count', lineOverrides: own });
const typed = () => f.draft({ tracking: 'count', purity: '80', finish: 'oxidised' });
const version = (made: { id: string; expectedVersion: number }) => ({ id: made.id, expectedVersion: made.expectedVersion });

describe('saveSetupAction', () => {
  it('changes how a product is counted, both ways, and keeps everything else', async () => {
    as(f.owner);
    const made = await f.make(calculator());
    const first = await setUpAs({ ...version(made), tracking: 'piece' });
    expect(first).toEqual({ status: 'saved', version: made.expectedVersion + 1 });
    expect(await f.product(made.id)).toMatchObject({ tracking: 'piece', method: 'calculator', silverCategoryId: f.silverId, lineOverrides: own });
    await setUpAs({ id: made.id, expectedVersion: made.expectedVersion + 1, tracking: 'count' });
    expect(await f.product(made.id)).toMatchObject({ tracking: 'count', lineOverrides: own });
  });

  it('asks for a silver type before the price is worked out, then takes purity and finish from it', async () => {
    as(f.owner);
    const made = await f.make(typed());
    expect(await setUpAs({ ...version(made), method: 'calculator' })).toMatchObject({ status: 'error' });
    expect((await f.product(made.id)).version).toBe(made.expectedVersion);
    expect(await setUpAs({ ...version(made), method: 'calculator', silverCategoryId: f.silverId })).toMatchObject({ status: 'saved' });
    expect(await f.product(made.id)).toMatchObject({
      method: 'calculator', silverCategoryId: f.silverId, purity: null, purityVerified: null, finish: null, lineOverrides: [],
    });
  });

  it('keeps the silver and drops the product’s own charges when the price is typed, as the old details form did', async () => {
    as(f.manager);
    const made = await f.make(calculator());
    expect(await setUpAs({ ...version(made), method: 'piece_rate' })).toMatchObject({ status: 'saved' });
    const [silver] = await db.select().from(silverCategories).where(eq(silverCategories.id, f.silverId));
    expect(await f.product(made.id)).toMatchObject({
      method: 'piece_rate', silverCategoryId: null, lineOverrides: [],
      purity: silver!.purity, purityVerified: silver!.purityVerified, finish: silver!.finish,
    });
  });

  it.each(['owner', 'manager'] as const)('removes the product’s own charges with another silver type, for the %s', async (who) => {
    as(f.owner);
    const made = await f.make(calculator());
    const other = await otherSilver();
    as(f[who]);
    expect(await setUpAs({ ...version(made), method: 'calculator', silverCategoryId: other })).toMatchObject({ status: 'saved' });
    expect(await f.product(made.id)).toMatchObject({ silverCategoryId: other, lineOverrides: [] });
  });

  it('refuses an Editor another silver type when the product has its own charges, and keeps them with the same one', async () => {
    as(f.owner);
    const made = await f.make(calculator());
    const other = await otherSilver();
    as(f.editor);
    expect(await setUpAs({ ...version(made), method: 'calculator', silverCategoryId: other })).toMatchObject({ status: 'error' });
    expect(await f.product(made.id)).toMatchObject({ silverCategoryId: f.silverId, lineOverrides: own, version: made.expectedVersion });
    as(f.owner);
    await setUpAs({ ...version(made), method: 'calculator', silverCategoryId: f.silverId, tracking: 'piece' });
    expect(await f.product(made.id)).toMatchObject({ tracking: 'piece', lineOverrides: own });
  });

  it('refuses a version that is no longer the newest', async () => {
    as(f.owner);
    const made = await f.make(typed());
    await setUpAs({ ...version(made), tracking: 'piece' });
    expect(await setUpAs({ ...version(made), tracking: 'count' })).toMatchObject({ status: 'error', message: expect.stringContaining('changed') as string });
    expect(await f.product(made.id)).toMatchObject({ tracking: 'piece' });
  });

  it.each([
    ['stock', (id: string) => f.addSize(id, { quantity: 2 })],
    ['a price', (id: string) => f.addSize(id, priceColumns)],
    ['a piece', async (id: string) => f.addPiece(id, (await f.addSize(id)).id)],
  ])('is locked once there is %s', async (_, add) => {
    as(f.owner);
    const made = await f.make(typed());
    await add(made.id);
    for (const change of [{ tracking: 'piece' as const }, { method: 'calculator' as const, silverCategoryId: f.silverId }]) {
      expect(await setUpAs({ ...version(made), ...change })).toMatchObject({ status: 'error' });
    }
    expect(await f.product(made.id)).toMatchObject({ tracking: 'count', method: 'piece_rate', version: made.expectedVersion });
  });

  it('refuses an Editor on a live product', async () => {
    as(f.owner);
    const made = await f.make(typed());
    await f.setState(made.id, 'published');
    as(f.editor);
    expect(await setUpAs({ ...version(made), tracking: 'piece' })).toMatchObject({ status: 'error' });
    expect(await f.product(made.id)).toMatchObject({ tracking: 'count', version: made.expectedVersion });
  });

  it('refuses an Editor the price method when the product has its own charges, but not the counting', async () => {
    as(f.owner);
    const made = await f.make(calculator());
    as(f.editor);
    expect(await setUpAs({ ...version(made), method: 'piece_rate' })).toMatchObject({ status: 'error' });
    expect(await f.product(made.id)).toMatchObject({ method: 'calculator', lineOverrides: own });
    // As the old details form: the charges stay, as the silver type does not change.
    expect(await setUpAs({ ...version(made), tracking: 'piece' })).toMatchObject({ status: 'saved' });
    expect(await f.product(made.id)).toMatchObject({ tracking: 'piece', lineOverrides: own });
  });
});
