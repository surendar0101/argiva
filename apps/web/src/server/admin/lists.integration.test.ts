// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
import {
  auditLogs,
  catalogPhotos,
  catalogPhotoUploads,
  catalogProducts,
  catalogProductSizes,
  categories,
  closeDb,
  getDb,
  occasions,
  sizeLists,
  sizeValues,
  styles,
  users,
  type UserRole,
} from '@argiva/db';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Viewer } from '../auth/guard';
import { listLists, saveSizeList, saveTag, type SizeListInput } from './lists';

const db = getDb();

type Result = { ok: boolean; reason?: string; message?: string };
function ok<T extends Result>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`refused: ${result.reason} (${result.message})`);
  return result as Extract<T, { ok: true }>;
}

let counter = 0;
const unique = (label: string) => `${label} ${++counter}`;

async function addPerson(role: UserRole): Promise<Viewer> {
  const [user] = await db
    .insert(users)
    .values({ email: `lists-${role}-${++counter}@example.test`, name: `Lists ${role}`, role })
    .returning();
  return { id: user!.id, name: user!.name, email: user!.email, role: role as Viewer['role'] };
}

let owner: Viewer;
let manager: Viewer;
let editor: Viewer;
let categoryId: string;

beforeAll(async () => {
  owner = await addPerson('owner');
  manager = await addPerson('manager');
  editor = await addPerson('catalog_editor');
  const [category] = await db.insert(categories).values({ name: 'Lists test', slug: `lists-test-${Date.now()}` }).returning();
  categoryId = category!.id;
});

// The other files share this database and empty some of the tables these rows point at.
afterAll(async () => {
  await db.delete(catalogPhotoUploads);
  await db.delete(catalogPhotos);
  await db.delete(catalogProductSizes);
  await db.delete(catalogProducts);
  await db.delete(sizeValues);
  await db.delete(sizeLists);
  await db.delete(occasions);
  await db.delete(styles);
  await db.delete(categories).where(eq(categories.id, categoryId));
  await closeDb();
});

const valuesOf = (listId: string) =>
  db.select().from(sizeValues).where(eq(sizeValues.listId, listId)).orderBy(asc(sizeValues.position));
const shape = async (listId: string) => (await valuesOf(listId)).map(({ label, retired }) => (retired ? `(${label})` : label));

async function makeList(...labels: string[]) {
  const name = unique('Rings');
  const saved = ok(await saveSizeList(owner, { name, values: labels.map((label) => ({ label, retired: false })) }));
  const values = await valuesOf(saved.id);
  const byLabel = new Map(values.map((value) => [value.label, value.id]));
  return { id: saved.id, name, version: saved.version, id_: (label: string) => byLabel.get(label)! };
}

/** A product that ticks this size, which is what "in use" means. */
async function useValue(listId: string, sizeValueId: string) {
  const [product] = await db
    .insert(catalogProducts)
    .values({
      code: `L-${++counter}`,
      name: 'Ring',
      categoryId,
      tracking: 'count',
      method: 'piece_rate',
      purity: '92.5',
      finish: 'plain',
      sizeListId: listId,
    })
    .returning();
  await db.insert(catalogProductSizes).values({ productId: product!.id, sizeValueId });
}

describe('who may manage lists', () => {
  it.each(['owner', 'manager'] as const)('lets the %s save all three lists', async (role) => {
    const viewer = role === 'owner' ? owner : manager;
    ok(await saveSizeList(viewer, { name: unique('List'), values: [] }));
    ok(await saveTag(viewer, 'occasion', { name: unique('Wedding'), retired: false }));
    ok(await saveTag(viewer, 'style', { name: unique('Antique'), retired: false }));
  });

  it('refuses the editor, who may still read them, and writes nothing', async () => {
    const before = [await db.select().from(sizeLists), await db.select().from(occasions), await db.select().from(styles)];
    expect(await saveSizeList(editor, { name: unique('List'), values: [] })).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await saveTag(editor, 'occasion', { name: unique('Wedding'), retired: false })).toMatchObject({ reason: 'forbidden' });
    expect(await saveTag(editor, 'style', { name: unique('Antique'), retired: false })).toMatchObject({ reason: 'forbidden' });
    expect([await db.select().from(sizeLists), await db.select().from(occasions), await db.select().from(styles)]).toEqual(before);
    ok(await listLists(editor));
  });

  it('goes by the role in the database, and refuses other staff', async () => {
    const claimed: Viewer = { ...editor, role: 'owner' };
    expect(await saveSizeList(claimed, { name: unique('List'), values: [] })).toMatchObject({ reason: 'forbidden' });
    const support = await addPerson('support');
    expect(await listLists(support)).toMatchObject({ reason: 'forbidden' });
  });
});

describe('size lists', () => {
  it('keeps the order given, and lists what was saved', async () => {
    const list = await makeList(' 12 ', '10', '11');
    expect(await shape(list.id)).toEqual(['12', '10', '11']);
    const found = ok(await listLists(owner)).sizeLists.find((item) => item.id === list.id);
    expect(found).toMatchObject({ name: list.name, version: 1 });
    expect(found!.values.map((value) => value.label)).toEqual(['12', '10', '11']);
    const audit = await db.select().from(auditLogs).where(eq(auditLogs.entityId, list.id));
    expect(audit.map((row) => [row.action, row.entityType])).toEqual([['list.saved', 'size_list']]);
  });

  it('refuses a name already used, whatever the capitals', async () => {
    const list = await makeList();
    expect(await saveSizeList(owner, { name: list.name.toUpperCase(), values: [] })).toMatchObject({ reason: 'duplicate_name' });
  });

  it.each<[string, Partial<SizeListInput>, string]>([
    ['an empty name', { name: ' ' }, 'invalid_name'],
    ['a long name', { name: 'a'.repeat(81) }, 'invalid_name'],
    ['an empty size', { values: [{ label: '', retired: false }] }, 'invalid_size_label'],
    ['a long size', { values: [{ label: 'a'.repeat(31), retired: false }] }, 'invalid_size_label'],
    ['the same size twice', { values: [{ label: 'S', retired: false }, { label: 's', retired: false }] }, 'duplicate_label'],
    ['a size from nowhere', { values: [{ id: '00000000-0000-4000-8000-000000000000', label: '1', retired: false }] }, 'not_found'],
  ])('refuses %s', async (_, over, reason) => {
    expect(await saveSizeList(owner, { name: unique('List'), values: [], ...over })).toMatchObject({ ok: false, reason });
  });

  it('refuses an out-of-date save and a save that changes nothing', async () => {
    const list = await makeList('1');
    const same = { id: list.id, name: list.name, values: [{ id: list.id_('1'), label: '1', retired: false }] };
    expect(await saveSizeList(owner, { ...same, expectedVersion: 1 })).toMatchObject({ reason: 'nothing_changed' });
    ok(await saveSizeList(owner, { ...same, name: unique('Renamed'), expectedVersion: 1 }));
    expect(await saveSizeList(manager, { ...same, name: unique('Again'), expectedVersion: 1 })).toMatchObject({ reason: 'stale' });
  });

  it('swaps two labels in one save, keeping the ids', async () => {
    const list = await makeList('A', 'B');
    const saved = ok(
      await saveSizeList(owner, {
        id: list.id,
        expectedVersion: 1,
        name: list.name,
        values: [
          { id: list.id_('A'), label: 'B', retired: false },
          { id: list.id_('B'), label: 'A', retired: false },
        ],
      }),
    );
    expect(saved.version).toBe(2);
    expect((await valuesOf(list.id)).map((value) => [value.id, value.label])).toEqual([
      [list.id_('A'), 'B'],
      [list.id_('B'), 'A'],
    ]);
  });

  it('retires a used value left out, and deletes an unused one', async () => {
    const list = await makeList('used', 'unused', 'kept');
    await useValue(list.id, list.id_('used'));
    ok(
      await saveSizeList(owner, {
        id: list.id,
        expectedVersion: 1,
        name: list.name,
        values: [{ id: list.id_('kept'), label: 'kept', retired: false }],
      }),
    );
    expect(await shape(list.id)).toEqual(['kept', '(used)']);
    expect((await valuesOf(list.id))[1]!.id).toBe(list.id_('used'));
  });

  it.each(['left out', 'sent as retired'])('un-retires a retired label that is added again, the old one %s', async (how) => {
    const list = await makeList('7', '8');
    const eight = { id: list.id_('8'), label: '8', retired: false };
    const seven = { id: list.id_('7'), label: '7', retired: true };
    ok(await saveSizeList(owner, { id: list.id, expectedVersion: 1, name: list.name, values: [seven, eight] }));
    const values = [eight, ...(how === 'left out' ? [] : [seven]), { label: '7', retired: false }];
    ok(await saveSizeList(owner, { id: list.id, expectedVersion: 2, name: list.name, values }));
    expect(await shape(list.id)).toEqual(['8', '7']);
    expect((await valuesOf(list.id))[1]!.id).toBe(list.id_('7'));
  });

  it('refuses renaming a value to the label of a used value that stays', async () => {
    const list = await makeList('7', '8');
    await useValue(list.id, list.id_('7'));
    const result = await saveSizeList(owner, {
      id: list.id,
      expectedVersion: 1,
      name: list.name,
      values: [{ id: list.id_('8'), label: '7', retired: false }],
    });
    expect(result).toMatchObject({ reason: 'duplicate_label' });
    expect(await shape(list.id)).toEqual(['7', '8']);
  });
});

describe('occasions and styles', () => {
  it.each(['occasion', 'style'] as const)('saves, renames and retires an %s', async (kind) => {
    const name = unique('Festival');
    const { id } = ok(await saveTag(owner, kind, { name, retired: false }));
    expect(await saveTag(manager, kind, { name: name.toLowerCase(), retired: false })).toMatchObject({ reason: 'duplicate_name' });
    expect(await saveTag(owner, kind, { id, name, retired: false })).toMatchObject({ reason: 'nothing_changed' });
    ok(await saveTag(manager, kind, { id, name: `${name} new`, retired: true }));
    const lists = ok(await listLists(owner));
    expect((kind === 'occasion' ? lists.occasions : lists.styles).find((tag) => tag.id === id)).toEqual({
      id,
      name: `${name} new`,
      retired: true,
    });
    const audit = await db.select().from(auditLogs).where(eq(auditLogs.entityId, id));
    expect(audit.map((row) => [row.action, row.entityType])).toEqual([
      ['list.saved', kind],
      ['list.saved', kind],
    ]);
  });

  it('refuses a bad name, an unknown kind and an unknown tag', async () => {
    expect(await saveTag(owner, 'occasion', { name: '--', retired: false })).toMatchObject({ reason: 'invalid_name' });
    expect(await saveTag(owner, 'colour' as 'style', { name: 'Red', retired: false })).toMatchObject({ reason: 'invalid_details' });
    const id = '00000000-0000-4000-8000-000000000000';
    expect(await saveTag(owner, 'style', { id, name: 'Red', retired: false })).toMatchObject({ reason: 'not_found' });
  });
});
