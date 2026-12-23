// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
import {
  auditLogs,
  catalogPieces,
  catalogProducts,
  catalogProductSizes,
  categories,
  changeRequests,
  closeDb,
  getDb,
  sizeLists,
  sizeValues,
  users,
  type UserRole,
} from '@argiva/db';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { ACTION_KIND } from '../../lib/history-kinds';
import type { Viewer } from '../auth/guard';
import { UNKNOWN_ENTITY, type AuditAction } from './audit';
import { listHistory } from './history';

const db = getDb();
const deps = { db };

let counter = 0;
const unique = () => ++counter;

async function addPerson(role: UserRole, options: { active?: boolean; name?: string } = {}) {
  const [user] = await db
    .insert(users)
    .values({
      email: `history-${role}-${unique()}-${Date.now()}@example.test`,
      name: options.name ?? `History ${role} ${counter}`,
      role,
      active: options.active ?? true,
    })
    .returning();
  return user!;
}

const viewerOf = (person: { id: string; name: string; email: string; role: string }): Viewer => ({
  id: person.id,
  name: person.name,
  email: person.email,
  role: person.role as Viewer['role'],
});

const ID = '3f2b8c1e-7a4d-4e6f-9b0a-1c2d3e4f5a6b';

async function record(
  userId: string | null,
  action: string,
  extra: { entityType?: string; entityId?: string; details?: unknown; at?: Date } = {},
) {
  const [row] = await db
    .insert(auditLogs)
    .values({
      userId,
      action,
      entityType: extra.entityType ?? 'user',
      entityId: extra.entityId ?? ID,
      details: extra.details === undefined ? null : extra.details,
      ...(extra.at ? { createdAt: extra.at } : {}),
    })
    .returning();
  return row!;
}

/** The catalogue rows this file makes. Others clear the tables they use, so none may be left. */
const made = { products: [] as string[], lists: [] as string[], categories: [] as string[] };

afterAll(async () => {
  if (made.products.length > 0) {
    await db.delete(catalogPieces).where(inArray(catalogPieces.productId, made.products));
    await db.delete(catalogProductSizes).where(inArray(catalogProductSizes.productId, made.products));
    await db.delete(catalogProducts).where(inArray(catalogProducts.id, made.products));
  }
  if (made.lists.length > 0) {
    await db.delete(sizeValues).where(inArray(sizeValues.listId, made.lists));
    await db.delete(sizeLists).where(inArray(sizeLists.id, made.lists));
  }
  if (made.categories.length > 0) await db.delete(categories).where(inArray(categories.id, made.categories));
  await closeDb();
});

/** One entry of every kind, all by `who`. */
async function oneOfEachKind(who: string) {
  await record(who, 'price.saved', { entityType: 'piece' });
  await record(who, 'product.saved', { entityType: 'product' });
  await record(who, 'stock.quantity_changed', { entityType: 'product_size' });
  await record(who, 'staff.role_changed');
  await record(who, 'sign_in.password');
}

const read = async (viewer: Viewer, filters: Parameters<typeof listHistory>[1] = {}) => {
  const result = await listHistory(viewer, filters, deps);
  if (!result.ok) throw new Error(`refused: ${result.reason}`);
  return result;
};

describe('who may read the history', () => {
  it('shows an Owner every kind', async () => {
    const owner = await addPerson('owner');
    await oneOfEachKind(owner.id);
    const { entries } = await read(viewerOf(owner), { userId: owner.id });
    expect(entries.map((entry) => entry.action).sort()).toEqual(
      ['price.saved', 'product.saved', 'sign_in.password', 'staff.role_changed', 'stock.quantity_changed'].sort(),
    );
  });

  it('shows a Manager prices, products and stock only', async () => {
    const owner = await addPerson('owner');
    const manager = await addPerson('manager');
    await oneOfEachKind(owner.id);
    const { entries } = await read(viewerOf(manager), { userId: owner.id });
    expect(entries.map((entry) => ACTION_KIND[entry.action as AuditAction]).sort()).toEqual(['prices', 'products', 'stock']);
  });

  it('keeps a Manager out of staff and sign-in entries even when the address asks for them', async () => {
    const owner = await addPerson('owner');
    const manager = await addPerson('manager');
    await oneOfEachKind(owner.id);
    for (const kind of ['staff', 'sign_in'] as const) {
      const { entries } = await read(viewerOf(manager), { userId: owner.id, kind });
      expect(entries.every((entry) => ['prices', 'products', 'stock'].includes(ACTION_KIND[entry.action as AuditAction]))).toBe(true);
    }
    // Whatever else is in the log, a Manager never gets an action outside their kinds, or one the code does not know.
    await record(owner.id, 'something.new');
    const { entries } = await read(viewerOf(manager), { userId: owner.id });
    expect(entries.map((entry) => entry.action)).not.toContain('something.new');
    expect(entries).toHaveLength(3);
  });

  it('lets an Owner see an action the code does not know', async () => {
    const owner = await addPerson('owner');
    await record(owner.id, 'something.new');
    const { entries } = await read(viewerOf(owner), { userId: owner.id });
    expect(entries.map((entry) => entry.action)).toEqual(['something.new']);
  });

  it('refuses a Catalog Editor, a deactivated person and an unknown viewer', async () => {
    const editor = await addPerson('catalog_editor');
    const gone = await addPerson('manager', { active: false });
    expect(await listHistory(viewerOf(editor), {}, deps)).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await listHistory(viewerOf(gone), {}, deps)).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await listHistory({ id: 'nobody', name: 'x', email: 'x@example.test', role: 'owner' }, {}, deps)).toMatchObject({
      ok: false,
      reason: 'forbidden',
    });
  });

  it('uses the role in the database, not the one the viewer claims', async () => {
    const demoted = await addPerson('catalog_editor');
    expect(await listHistory({ ...viewerOf(demoted), role: 'owner' }, {}, deps)).toMatchObject({ ok: false, reason: 'forbidden' });
    const manager = await addPerson('manager');
    await record(manager.id, 'staff.added');
    const { entries } = await read({ ...viewerOf(manager), role: 'owner' }, { userId: manager.id });
    expect(entries).toEqual([]);
  });
});

describe('paging', () => {
  it('lists newest first, fifty at a time, and goes on from the next page', async () => {
    const owner = await addPerson('owner');
    const base = Date.parse('2026-01-01T00:00:00Z');
    for (let index = 0; index < 60; index += 1) {
      await record(owner.id, 'product.published', { at: new Date(base + index * 1000), entityType: 'product' });
    }
    const first = await read(viewerOf(owner), { userId: owner.id });
    expect(first.entries).toHaveLength(50);
    expect(first.next).not.toBeNull();
    const times = first.entries.map((entry) => entry.at.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
    const second = await read(viewerOf(owner), { userId: owner.id, before: first.next! });
    expect(second.entries).toHaveLength(10);
    expect(second.next).toBeNull();
    expect(second.entries[0]!.at.getTime()).toBeLessThan(first.entries.at(-1)!.at.getTime());
  });

  it('pages through entries with the same time without losing or repeating one', async () => {
    const owner = await addPerson('owner');
    const at = new Date('2026-02-02T10:00:00.123Z');
    for (let index = 0; index < 120; index += 1) {
      await record(owner.id, 'product.published', { at, entityType: 'product' });
    }
    const seen: string[] = [];
    let before: string | undefined;
    for (let pages = 0; pages < 5; pages += 1) {
      const page = await read(viewerOf(owner), { userId: owner.id, ...(before ? { before } : {}) });
      seen.push(...page.entries.map((entry) => entry.id));
      if (!page.next) break;
      before = page.next;
    }
    expect(seen).toHaveLength(120);
    expect(new Set(seen).size).toBe(120);
  });

  it('keeps the exact time of an entry, not only its milliseconds, when it goes on', async () => {
    const owner = await addPerson('owner');
    // Times that differ only in microseconds, which a JavaScript date cannot hold.
    await db.execute(sql`
      insert into audit_logs (user_id, action, entity_type, entity_id, created_at)
      select ${owner.id}::uuid, 'product.published', 'product', ${ID}, timestamptz '2026-04-04 10:00:00.100000+00' + (n || ' microseconds')::interval
      from generate_series(1, 120) as n`);
    const seen: string[] = [];
    let before: string | undefined;
    for (let pages = 0; pages < 5; pages += 1) {
      const page = await read(viewerOf(owner), { userId: owner.id, ...(before ? { before } : {}) });
      seen.push(...page.entries.map((entry) => entry.id));
      if (!page.next) break;
      before = page.next;
    }
    expect(seen).toHaveLength(120);
    expect(new Set(seen).size).toBe(120);
  });

  it('starts from the beginning when the page marker is not one of ours', async () => {
    const owner = await addPerson('owner');
    await record(owner.id, 'product.published', { entityType: 'product' });
    for (const before of ['nonsense', "2026-01-01'; drop table audit_logs; --|x", '2026-01-01T00:00:00Z|not-an-id', '']) {
      const { entries } = await read(viewerOf(owner), { userId: owner.id, before });
      expect(entries).toHaveLength(1);
    }
  });
});

describe('the filters', () => {
  it('reads dates as whole days in India time, both ends included', async () => {
    const owner = await addPerson('owner');
    const at = (iso: string) => record(owner.id, 'product.published', { at: new Date(iso), entityType: 'product' });
    // 9 March 23:59:59 India time, then 10 March 00:00:00, 10 March 23:59:59, 11 March 00:00:00.
    const lateNineth = await at('2026-03-09T18:29:59Z');
    const earlyTenth = await at('2026-03-09T18:30:00Z');
    const lateTenth = await at('2026-03-10T18:29:59Z');
    const earlyEleventh = await at('2026-03-10T18:30:00Z');
    const ids = async (filters: { from?: string; to?: string }) =>
      (await read(viewerOf(owner), { userId: owner.id, ...filters })).entries.map((entry) => entry.id).sort();
    expect(await ids({ from: '2026-03-10', to: '2026-03-10' })).toEqual([earlyTenth.id, lateTenth.id].sort());
    expect(await ids({ from: '2026-03-10' })).toEqual([earlyTenth.id, lateTenth.id, earlyEleventh.id].sort());
    expect(await ids({ to: '2026-03-09' })).toEqual([lateNineth.id]);
    expect(await ids({ from: '2026-03-11', to: '2026-03-10' })).toEqual([]);
  });

  it('ignores a date that is not a real day', async () => {
    const owner = await addPerson('owner');
    await record(owner.id, 'product.published', { entityType: 'product' });
    for (const from of ['2026-02-30', 'yesterday', '2026-13-01', "2026-01-01' or '1'='1"]) {
      const { entries } = await read(viewerOf(owner), { userId: owner.id, from });
      expect(entries).toHaveLength(1);
    }
  });

  it('filters by kind and by person', async () => {
    const owner = await addPerson('owner');
    const other = await addPerson('manager');
    await oneOfEachKind(owner.id);
    await record(other.id, 'price.saved', { entityType: 'piece' });
    const kinds = async (filters: Parameters<typeof listHistory>[1]) =>
      (await read(viewerOf(owner), filters)).entries.map((entry) => entry.action).sort();
    expect(await kinds({ userId: owner.id, kind: 'prices' })).toEqual(['price.saved']);
    expect(await kinds({ userId: owner.id, kind: 'staff' })).toEqual(['staff.role_changed']);
    expect(await kinds({ userId: owner.id, kind: 'sign_in' })).toEqual(['sign_in.password']);
    expect(await kinds({ userId: other.id })).toEqual(['price.saved']);
    expect(await kinds({ userId: other.id, kind: 'stock' })).toEqual([]);
  });

  it('ignores a kind or person it does not recognise', async () => {
    const owner = await addPerson('owner');
    await record(owner.id, 'product.published', { entityType: 'product' });
    for (const kind of ["toString", "__proto__", "all", "prices; drop table audit_logs"]) {
      const { entries } = await read(viewerOf(owner), { userId: owner.id, kind });
      expect(entries).toHaveLength(1);
    }
    const { entries } = await read(viewerOf(owner), { userId: "x' or '1'='1" });
    expect(entries.length).toBeGreaterThan(0);
  });

  it('lists the people there are to choose from', async () => {
    const owner = await addPerson('owner', { name: 'Zed Chooser' });
    const { people } = await read(viewerOf(owner));
    expect(people).toContainEqual({ id: owner.id, name: 'Zed Chooser' });
  });
});

describe('what an entry holds', () => {
  it('gives the name of the person who acted', async () => {
    const owner = await addPerson('owner', { name: 'Asha Actor' });
    await record(owner.id, 'product.published', { entityType: 'product' });
    const { entries } = await read(viewerOf(owner), { userId: owner.id });
    expect(entries[0]!.actor).toEqual({ id: owner.id, name: 'Asha Actor' });
  });

  it('looks up the names of products, sizes, pieces, people and requests, and leaves a missing one out', async () => {
    const owner = await addPerson('owner');
    const staff = await addPerson('manager', { name: 'Meera Manager' });
    const tag = `${unique()}-${Date.now()}`;
    const [category] = await db.insert(categories).values({ name: `History ${tag}`, slug: `history-${tag}` }).returning();
    const [list] = await db.insert(sizeLists).values({ name: `History sizes ${tag}` }).returning();
    made.categories.push(category!.id);
    made.lists.push(list!.id);
    const [value] = await db.insert(sizeValues).values({ listId: list!.id, label: '14', position: 0 }).returning();
    const [product] = await db
      .insert(catalogProducts)
      .values({ name: `History kada ${tag}`, code: `HK-${tag}`, categoryId: category!.id, tracking: 'piece', method: 'piece_rate', purity: '92.5', finish: 'plain', sizeListId: list!.id })
      .returning();
    made.products.push(product!.id);
    const [size] = await db.insert(catalogProductSizes).values({ productId: product!.id, sizeValueId: value!.id }).returning();
    const [piece] = await db
      .insert(catalogPieces)
      .values({ productId: product!.id, sizeId: size!.id, code: `HK-${tag}-1`, weightCentigrams: 100, state: 'waiting_price' })
      .returning();
    const [request] = await db
      .insert(changeRequests)
      .values({
        targetType: 'silver_category',
        targetId: null,
        baseVersion: 0,
        before: null,
        after: { name: `History request ${tag}` } as never,
        requestedBy: staff.id,
      })
      .returning();
    const missing = '9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e';
    await record(owner.id, 'stock.quantity_changed', { entityType: 'product_size', entityId: size!.id, details: { productId: product!.id } });
    await record(owner.id, 'stock.piece_changed', { entityType: 'piece', entityId: piece!.id });
    await record(owner.id, 'staff.role_changed', { entityType: 'user', entityId: staff.id });
    await record(owner.id, 'change_request.approved', { entityType: 'change_request', entityId: request!.id, details: { requestedBy: staff.id } });
    await record(owner.id, 'product.published', { entityType: 'product', entityId: missing });
    const { entries } = await read(viewerOf(owner), { userId: owner.id });
    const names = entries[0]!.names;
    expect(names.get(size!.id)).toContain(`History kada ${tag}`);
    expect(names.get(size!.id)).toContain('14');
    expect(names.get(product!.id)).toBe(`History kada ${tag}`);
    expect(names.get(piece!.id)).toContain(`HK-${tag}-1`);
    expect(names.get(staff.id)).toBe('Meera Manager');
    expect(names.get(request!.id)).toBe(`History request ${tag}`);
    expect(names.has(missing)).toBe(false);
    // Every entry on the page shares the one set of names.
    expect(entries.every((entry) => entry.names === names)).toBe(true);
    await db.delete(changeRequests).where(eq(changeRequests.id, request!.id));
  });

  it('keeps what a failed sign-in stored out of the entry, and names the person only if they are known', async () => {
    const owner = await addPerson('owner');
    const known = await addPerson('manager', { name: 'Known Person' });
    await record(null, 'sign_in.password_failed', { entityId: known.id, details: { reason: 'wrong_password', email: 'typed@example.test' } });
    await record(null, 'sign_in.password_failed', { entityId: UNKNOWN_ENTITY, details: { reason: 'wrong_password', email: 'secret-typed@example.test' } });
    await record(null, 'sign_in.google_refused', { entityId: UNKNOWN_ENTITY, details: { email: 'g@example.test' } });
    const { entries } = await read(viewerOf(owner), { kind: 'sign_in', from: '2000-01-01' });
    const failures = entries.filter((entry) => entry.action === 'sign_in.password_failed' || entry.action === 'sign_in.google_refused');
    expect(failures.length).toBeGreaterThanOrEqual(3);
    for (const entry of failures) expect(entry.details).toEqual({});
    expect(JSON.stringify(failures)).not.toContain('example.test');
    const forKnown = failures.find((entry) => entry.entityId === known.id);
    expect(forKnown!.names.get(known.id)).toBe('Known Person');
  });

  it('never fails on details that are missing, not an object, or full of the wrong types', async () => {
    const owner = await addPerson('owner');
    for (const details of [null, 'text', 7, ['a'], { from: 3, to: {} }]) {
      await record(owner.id, 'category.saved', { entityType: 'silver_category', details });
    }
    const { entries } = await read(viewerOf(owner), { userId: owner.id });
    expect(entries).toHaveLength(5);
    for (const entry of entries) expect(typeof entry.details).toBe('object');
    expect(entries.every((entry) => !Array.isArray(entry.details))).toBe(true);
  });
});
