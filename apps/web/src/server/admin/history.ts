import {
  auditLogs,
  catalogPieces,
  catalogProducts,
  catalogProductSizes,
  changeRequests,
  sizeValues,
  users,
} from '@argiva/db';
import { and, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { actionsOfKinds, isKind, kindsFor, type HistoryKind } from '../../lib/history-kinds';
import { sizeName } from '../../lib/product-labels';
import type { Viewer } from '../auth/guard';
import type { AuditTransaction } from './audit';
import {
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  refuse,
  requireActor,
  type PricingDeps,
  type PricingResult,
} from './pricing-shared';

/**
 * The history screen's reads: the audit log, newest first, fifty at a time. Read only. What a
 * person may see is decided here, in the query, from their role in the database: a Manager's
 * query only ever asks for prices, products and stock, whatever the address says.
 *
 * Paging is by position, not by page number: "before this time and this entry", so entries written
 * while someone reads cannot shift the next page. The time in the marker is kept to the
 * microsecond, as the database holds it.
 *
 * Newest-first paging reads `audit_logs` in (created_at, id) order. At the volume of a small shop
 * that is fast without help; an index on (created_at desc, id desc) is the thing to add if the
 * table ever grows large.
 */

export const PAGE_SIZE = 50;

export interface HistoryFilters {
  /** Only this kind. A kind the viewer may not read, or not a kind, is ignored. */
  kind?: string | undefined;
  /** Only entries by this person. */
  userId?: string | undefined;
  /** A day as `2026-03-10`, in India time: from the start of it. */
  from?: string | undefined;
  /** A day as `2026-03-10`, in India time: to the end of it. */
  to?: string | undefined;
  /** The `next` of the page before. */
  before?: string | undefined;
}

export interface HistoryEntry {
  id: string;
  at: Date;
  /** The stored action. A string, because an older or newer version may have written one this one does not know. */
  action: string;
  actor: { id: string; name: string } | null;
  entityType: string;
  entityId: string;
  /** Plain values only; `{}` when nothing readable was stored, and always `{}` for a failed sign-in. */
  details: Record<string, unknown>;
  /** Names for the ids in this entry and its details: people, products, sizes, pieces, requests. Shared by the whole page. */
  names: ReadonlyMap<string, string>;
}

export interface HistoryPage {
  entries: HistoryEntry[];
  /** Pass as `before` for the older entries; null on the last page. */
  next: string | null;
  people: { id: string; name: string }[];
}

/** Refusals and failed attempts: only that they happened, when, and who it was if known. */
const REFUSALS = ['sign_in.password_failed', 'sign_in.google_refused', 'code.failed', 'password.change_failed'];

const DAY = /^(19|20|21)\d{2}-\d{2}-\d{2}$/;
function validDay(value: unknown): string | null {
  if (typeof value !== 'string' || !DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : null;
}

const MARKER = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z)\|([0-9a-f-]{36})$/i;
function validMarker(value: unknown): { at: string; id: string } | null {
  const found = typeof value === 'string' ? MARKER.exec(value) : null;
  return found && isId(found[2]) ? { at: found[1]!, id: found[2] } : null;
}

const UUID_IN_TEXT = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
/** The ids named by an entry, whose names are looked up for the whole page at once. */
const DETAIL_IDS = ['productId', 'copiedFrom', 'sizeId', 'fromSize', 'requestedBy', 'itemId'];

function idsIn(entityId: string, details: Record<string, unknown>, action: string): string[] {
  const found = new Set<string>();
  if (isId(entityId)) found.add(entityId);
  for (const key of DETAIL_IDS) {
    const value = details[key];
    if (isId(value)) found.add(value);
  }
  // The sizes of a product name their size values inside text.
  if (action === 'stock.sizes_saved') {
    for (const key of ['from', 'to']) {
      const value = details[key];
      if (typeof value === 'string') for (const match of value.matchAll(UUID_IN_TEXT)) found.add(match[0]);
    }
  }
  return [...found];
}

const plainDetails = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

async function lookUpNames(tx: AuditTransaction, ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  const [people, products, sizes, pieces, values, requests] = await Promise.all([
    tx.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids)),
    tx.select({ id: catalogProducts.id, name: catalogProducts.name }).from(catalogProducts).where(inArray(catalogProducts.id, ids)),
    tx
      .select({ id: catalogProductSizes.id, product: catalogProducts.name, label: sizeValues.label })
      .from(catalogProductSizes)
      .innerJoin(catalogProducts, eq(catalogProducts.id, catalogProductSizes.productId))
      .leftJoin(sizeValues, eq(sizeValues.id, catalogProductSizes.sizeValueId))
      .where(inArray(catalogProductSizes.id, ids)),
    tx
      .select({ id: catalogPieces.id, code: catalogPieces.code, product: catalogProducts.name })
      .from(catalogPieces)
      .innerJoin(catalogProducts, eq(catalogProducts.id, catalogPieces.productId))
      .where(inArray(catalogPieces.id, ids)),
    tx.select({ id: sizeValues.id, label: sizeValues.label }).from(sizeValues).where(inArray(sizeValues.id, ids)),
    tx
      .select({ id: changeRequests.id, name: sql<string | null>`${changeRequests.after} ->> 'name'` })
      .from(changeRequests)
      .where(inArray(changeRequests.id, ids)),
  ]);
  for (const row of values) names.set(row.id, row.label);
  for (const row of requests) if (row.name) names.set(row.id, row.name);
  for (const row of people) names.set(row.id, row.name);
  for (const row of products) names.set(row.id, row.name);
  for (const row of sizes) names.set(row.id, `${row.product}, ${sizeName(row.label).toLowerCase()}`);
  for (const row of pieces) names.set(row.id, `piece ${row.code} of ${row.product}`);
  return names;
}

/**
 * One page of the history. `kind`, `userId`, `from`, `to` and `before` come from the address, so each
 * is checked and, if it is not what it should be, ignored.
 */
export async function listHistory(
  viewer: Viewer,
  filters: HistoryFilters,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<HistoryPage>> {
  if (!mayAttempt(viewer, 'audit.view')) return refuse('forbidden');
  return inTransaction<PricingResult<HistoryPage>>(deps, async (tx) => {
    // The role in the database decides what may be read, not the one the viewer carries.
    const actor = await requireActor(tx, viewer, 'audit.view');
    const allowed = kindsFor(actor.role);
    const ownerSeesAll = allowed.length === kindsFor('owner').length;

    const kind: HistoryKind | null = isKind(filters.kind) && allowed.includes(filters.kind) ? filters.kind : null;
    const conditions: SQL[] = [];
    if (kind) conditions.push(inArray(auditLogs.action, actionsOfKinds([kind])));
    // An Owner with no kind chosen also sees actions this version does not know; nobody else does.
    else if (!ownerSeesAll) conditions.push(inArray(auditLogs.action, actionsOfKinds(allowed)));
    if (isId(filters.userId)) conditions.push(eq(auditLogs.userId, filters.userId));
    const from = validDay(filters.from);
    const to = validDay(filters.to);
    if (from) conditions.push(sql`${auditLogs.createdAt} >= ((${from}::date)::timestamp at time zone 'Asia/Kolkata')`);
    if (to) conditions.push(sql`${auditLogs.createdAt} < (((${to}::date + 1))::timestamp at time zone 'Asia/Kolkata')`);
    const marker = validMarker(filters.before);
    if (marker) conditions.push(sql`(${auditLogs.createdAt}, ${auditLogs.id}) < (${marker.at}::timestamptz, ${marker.id}::uuid)`);

    const rows = await tx
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        // A failed attempt never leaves the database with what was stored for it.
        details: sql<unknown>`case when ${inArray(auditLogs.action, REFUSALS)} then null else ${auditLogs.details} end`,
        createdAt: auditLogs.createdAt,
        marker: sql<string>`to_char(${auditLogs.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        actorId: users.id,
        actorName: users.name,
      })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.userId))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(PAGE_SIZE + 1);

    const page = rows.slice(0, PAGE_SIZE);
    const last = page.at(-1);
    const next = rows.length > PAGE_SIZE && last ? `${last.marker}|${last.id}` : null;

    const wanted = new Set<string>();
    for (const row of page) for (const found of idsIn(row.entityId, plainDetails(row.details), row.action)) wanted.add(found);
    const names = await lookUpNames(tx, [...wanted]);

    const entries: HistoryEntry[] = page.map((row) => ({
      id: row.id,
      at: row.createdAt,
      action: row.action,
      actor: row.actorId && row.actorName ? { id: row.actorId, name: row.actorName } : null,
      entityType: row.entityType,
      entityId: row.entityId,
      details: plainDetails(row.details),
      names,
    }));
    const people = await tx.select({ id: users.id, name: users.name }).from(users).orderBy(users.name, users.id);
    return { ok: true, entries, next, people };
  });
}
