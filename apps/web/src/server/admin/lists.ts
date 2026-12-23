import { catalogProductSizes, occasions, sizeLists, sizeValues, styles } from '@argiva/db';
import { planSizeValues, type SizeValueEntry } from '@argiva/domain';
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { sizeListSchema, tagSchema, type SizeListInput, type TagInput } from '../../lib/product-schema';
import type { Viewer } from '../auth/guard';
import { recordAudit, type AuditTransaction } from './audit';
import {
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  refusalFor,
  refuse,
  requireActor,
  sameName,
  stop,
  takePricingLock,
  type PricingDeps,
  type PricingResult,
} from './pricing-shared';
import { readFor } from './read';

/**
 * Size lists, occasions and styles. Owner and Manager manage them; everyone who sees products reads
 * them. A size value that a product uses is retired, never deleted. Occasions and styles are only
 * ever retired. They have no version, so the later of two saves wins.
 */

export interface SizeValueView {
  id: string;
  label: string;
  retired: boolean;
}

export interface SizeListView {
  id: string;
  name: string;
  version: number;
  /** In order. */
  values: SizeValueView[];
}

export interface TagView {
  id: string;
  name: string;
  retired: boolean;
}

export type { SizeListInput, TagInput };

export type TagKind = 'occasion' | 'style';

const TAG_TABLES = { occasion: occasions, style: styles } as const;

/** Every size list, occasion and style, retired ones included. */
export async function listLists(
  viewer: Viewer,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ sizeLists: SizeListView[]; occasions: TagView[]; styles: TagView[] }>> {
  type Lists = PricingResult<{ sizeLists: SizeListView[]; occasions: TagView[]; styles: TagView[] }>;
  if (!mayAttempt(viewer, 'products.view')) return refuse('forbidden');
  return readFor<Lists>(deps, viewer, 'products.view', async (db) => {
    const tags = (table: typeof occasions | typeof styles) =>
      db.select().from(table).orderBy(sql`lower(${table.name})`, asc(table.id));
    // A list before its values, so a list's version is never newer than its values: see getProduct.
    const readSizeLists = async () => {
      const lists = await db.select().from(sizeLists).orderBy(sql`lower(${sizeLists.name})`, asc(sizeLists.id));
      const values = await db.select().from(sizeValues).orderBy(asc(sizeValues.position), asc(sizeValues.id));
      return { lists, values };
    };
    const [{ lists, values }, occasionTags, styleTags] = await Promise.all([readSizeLists(), tags(occasions), tags(styles)]);
    return {
      ok: true,
      sizeLists: lists.map(({ id, name, version }) => ({
        id,
        name,
        version,
        values: values
          .filter((value) => value.listId === id)
          .map((value) => ({ id: value.id, label: value.label, retired: value.retired })),
      })),
      occasions: occasionTags,
      styles: styleTags,
    };
  });
}

type Entry = SizeValueEntry;

/** Works out the values the list should hold afterwards (see `planSizeValues`). */
async function planValues(tx: AuditTransaction, existing: SizeValueView[], given: Entry[]) {
  const used = existing.length
    ? await tx
        .selectDistinct({ id: catalogProductSizes.sizeValueId })
        .from(catalogProductSizes)
        .where(
          inArray(
            catalogProductSizes.sizeValueId,
            existing.map((value) => value.id),
          ),
        )
    : [];
  const plan = planSizeValues(existing, given, new Set(used.map((row) => row.id!)));
  if (!plan.ok) stop(plan.reason);
  return plan;
}

async function writeValues(
  tx: AuditTransaction,
  listId: string,
  existing: SizeValueView[],
  { final, removed }: { final: Entry[]; removed: string[] },
): Promise<void> {
  if (removed.length) await tx.delete(sizeValues).where(inArray(sizeValues.id, removed));
  // The unique index is checked row by row, so renamed values first step aside (to their own id,
  // which is longer than any label can be). Two values can then swap labels.
  const labels = new Map(existing.map((value) => [value.id, value.label]));
  for (const { id, label: next } of final) {
    if (id !== undefined && labels.get(id) !== next) {
      await tx.update(sizeValues).set({ label: id }).where(eq(sizeValues.id, id));
    }
  }
  for (const [position, { id, label: text, retired }] of final.entries()) {
    if (id === undefined) await tx.insert(sizeValues).values({ listId, label: text, position, retired });
    else await tx.update(sizeValues).set({ label: text, position, retired }).where(eq(sizeValues.id, id));
  }
}

const SIZE_LIST_REASONS = { name: 'invalid_name', values: 'invalid_size_label' } as const;

/** Creates (no `id`) or changes a size list and its values. */
export async function saveSizeList(
  viewer: Viewer,
  input: SizeListInput,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ id: string; version: number }>> {
  type Saved = PricingResult<{ id: string; version: number }>;
  if (!mayAttempt(viewer, 'lists.manage')) return refuse('forbidden');
  const parsed = sizeListSchema.safeParse(input);
  if (!parsed.success) return refusalFor(parsed.error, SIZE_LIST_REASONS);
  const { id, expectedVersion, name, values } = parsed.data;
  if (id !== undefined && !isId(id)) return refuse('not_found');
  if (id !== undefined && expectedVersion === undefined) return refuse('invalid_details');

  return inTransaction<Saved>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'lists.manage');
    await takePricingLock(tx);
    let current: { name: string; version: number } | null = null;
    let existing: SizeValueView[] = [];
    if (id !== undefined) {
      const [row] = await tx.select().from(sizeLists).where(eq(sizeLists.id, id));
      if (!row) stop('not_found');
      if (row.version !== expectedVersion) stop('stale');
      current = row;
      existing = await tx
        .select({ id: sizeValues.id, label: sizeValues.label, retired: sizeValues.retired })
        .from(sizeValues)
        .where(eq(sizeValues.listId, id))
        .orderBy(asc(sizeValues.position), asc(sizeValues.id));
    }
    const plan = await planValues(tx, existing, values);
    const describe = (listName: string, list: Entry[]) =>
      JSON.stringify({ name: listName, values: list.map((v) => ({ label: v.label, retired: v.retired })) });
    const from = current ? describe(current.name, existing) : null;
    const to = describe(name, plan.final);
    if (from === to && !plan.removed.length) stop('nothing_changed');
    const same = sameName(sizeLists.name, name);
    const [clash] = await tx
      .select({ id: sizeLists.id })
      .from(sizeLists)
      .where(id ? and(same, ne(sizeLists.id, id)) : same)
      .limit(1);
    if (clash) stop('duplicate_name');

    let saved: { id: string; version: number };
    if (id === undefined) {
      const [row] = await tx.insert(sizeLists).values({ name }).returning();
      saved = row!;
    } else {
      const [row] = await tx
        .update(sizeLists)
        .set({ name, version: sql`${sizeLists.version} + 1` })
        .where(and(eq(sizeLists.id, id), eq(sizeLists.version, current!.version)))
        .returning();
      if (!row) stop('stale');
      saved = row;
    }
    await writeValues(tx, saved.id, existing, plan);
    await recordAudit(tx, {
      userId: actor.id,
      action: 'list.saved',
      entityType: 'size_list',
      entityId: saved.id,
      details: { created: !current, version: saved.version, from, to },
    });
    return { ok: true, id: saved.id, version: saved.version };
  });
}

/** Creates (no `id`) or changes an occasion or a style. */
export async function saveTag(
  viewer: Viewer,
  kind: TagKind,
  input: TagInput,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ id: string }>> {
  if (!mayAttempt(viewer, 'lists.manage')) return refuse('forbidden');
  if (kind !== 'occasion' && kind !== 'style') return refuse('invalid_details');
  const table = TAG_TABLES[kind];
  const parsed = tagSchema.safeParse(input);
  if (!parsed.success) return refusalFor(parsed.error, { name: 'invalid_name', retired: 'invalid_status' });
  const { id, name, retired } = parsed.data;
  if (id !== undefined && !isId(id)) return refuse('not_found');

  return inTransaction<PricingResult<{ id: string }>>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'lists.manage');
    await takePricingLock(tx);
    const [current] = id === undefined ? [] : await tx.select().from(table).where(eq(table.id, id));
    if (id !== undefined && !current) stop('not_found');
    if (current && current.name === name && current.retired === retired) stop('nothing_changed');
    const same = sameName(table.name, name);
    const [clash] = await tx
      .select({ id: table.id })
      .from(table)
      .where(id ? and(same, ne(table.id, id)) : same)
      .limit(1);
    if (clash) stop('duplicate_name');
    const [row] = current
      ? await tx.update(table).set({ name, retired }).where(eq(table.id, current.id)).returning()
      : await tx.insert(table).values({ name, retired }).returning();
    await recordAudit(tx, {
      userId: actor.id,
      action: 'list.saved',
      entityType: kind,
      entityId: row!.id,
      details: {
        created: !current,
        from: current ? JSON.stringify({ name: current.name, retired: current.retired }) : null,
        to: JSON.stringify({ name, retired }),
      },
    });
    return { ok: true, id: row!.id };
  });
}
