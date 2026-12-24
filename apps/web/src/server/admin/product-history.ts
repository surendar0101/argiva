import { auditLogs, users } from '@argiva/db';
import { sql, type SQL } from 'drizzle-orm';
import type { AuditAction, AuditTransaction } from './audit';

/**
 * What History says about one product, read in the order of the versions its entries made, never by
 * time. The rows are narrowed by the index `audit_logs_product_version_idx`, so the entity type and
 * the version are written here exactly as the index has them.
 */

/** What another person did besides changing a field, as `elsewhere` names it. */
export type Elsewhere = 'sizes' | 'photos' | 'pieces' | 'charges' | 'setup' | 'state';

/**
 * Every History action that raises a product's version. `fields` is a save of details, which is
 * sorted by the keys it changed. A new action that raises the version belongs here
 * (product-history.test.ts fails until it is).
 */
export const VERSION_ACTIONS = {
  'product.saved': 'fields',
  'product.published': 'state',
  'product.unpublished': 'state',
  'product.archived': 'state',
  'product.restored': 'state',
  'stock.sizes_saved': 'sizes',
  'stock.pieces_added': 'pieces',
  'photo.added': 'photos',
  'photo.replaced': 'photos',
  'photo.reordered': 'photos',
  'photo.removed': 'photos',
  'photo.alt_changed': 'photos',
} as const satisfies Partial<Record<AuditAction, 'fields' | Elsewhere>>;

const version = sql`((${auditLogs.details} ->> 'version'))::int`;
const ofProduct = (productId: string) => sql`${auditLogs.entityType} = 'product' and ${auditLogs.entityId} = ${productId}`;
const list = (values: readonly string[]) => sql.join(values.map((value) => sql`${value}`), sql`, `);
/** A new product's entry has nothing to compare with, so it changed nothing. */
const before = sql`(${auditLogs.details} ->> 'from')::jsonb`;
const after = sql`(${auditLogs.details} ->> 'to')::jsonb`;

interface Who {
  userId: string | null;
  by: string | null;
  at: string;
}
type WhoRow = { user_id: string | null; by: string | null; created_at: string };
const who = (row: WhoRow): Who => ({ userId: row.user_id, by: row.by, at: new Date(row.created_at).toISOString() });

export interface Change extends Who {
  action: keyof typeof VERSION_ACTIONS;
  version: number;
  /** The keys a save of details changed. */
  changed: string[];
  /** `shownFields` before and after, to be compared without the order of its charges. */
  shown: [unknown, unknown];
}

/**
 * The entries that raised the version above `seenVersion`, newest first. Of the two copies of the
 * details a save records, only which of `keys` differ comes back, not their long texts.
 */
export async function changesSince(tx: AuditTransaction, productId: string, seenVersion: number, keys: readonly string[]) {
  // Only a save of details holds JSON here: a photo's `from` is plain words, so it is never parsed.
  const saved = (value: SQL) => sql`case when ${auditLogs.action} = 'product.saved' then ${value} end`;
  const rows = (await tx.execute(sql`
    with entries as materialized (
      select ${auditLogs.action} as action, ${auditLogs.userId} as user_id, ${auditLogs.createdAt} as created_at,
        ${version} as version, ${saved(before)} as f, ${saved(after)} as t
      from ${auditLogs}
      where ${ofProduct(productId)} and ${version} > ${seenVersion} and ${auditLogs.action} in (${list(Object.keys(VERSION_ACTIONS))})
    )
    select e.action, e.user_id, ${users.name} as by, e.created_at, e.version,
      case when e.f is null then '{}'::text[]
        else array(select k from unnest(array[${list(keys)}]::text[]) as k where e.f -> k is distinct from e.t -> k) end as changed,
      e.f -> 'shownFields' as shown_from, e.t -> 'shownFields' as shown_to
    from entries e left join ${users} on ${users.id} = e.user_id
    order by e.version desc
  `)) as unknown as (WhoRow & {
    action: Change['action'];
    version: number;
    changed: string[];
    shown_from: unknown;
    shown_to: unknown;
  })[];
  return rows.map((row): Change => ({
    ...who(row),
    action: row.action,
    version: row.version,
    changed: row.changed,
    shown: [row.shown_from, row.shown_to],
  }));
}

/** The latest save that changed any of `keys`, with what it left in each. */
export async function lastSet(tx: AuditTransaction, productId: string, keys: readonly string[]) {
  const differs = sql.join(keys.map((key) => sql`j.f -> ${key}::text is distinct from j.t -> ${key}::text`), sql` or `);
  const values = sql.join(keys.map((key) => sql`${key}::text, j.t -> ${key}::text`), sql`, `);
  // `offset 0` keeps each entry's text from being parsed again for every key.
  const [row] = (await tx.execute(sql`
    select ${auditLogs.userId} as user_id, ${users.name} as by, ${auditLogs.createdAt} as created_at, jsonb_build_object(${values}) as set
    from ${auditLogs}
    cross join lateral (select ${before} as f, ${after} as t offset 0) j
    left join ${users} on ${users.id} = ${auditLogs.userId}
    where ${ofProduct(productId)} and ${auditLogs.action} = 'product.saved' and ${auditLogs.details} ->> 'from' is not null and (${differs})
    order by ${version} desc
    limit 1
  `)) as unknown as (WhoRow & { set: Record<string, unknown> })[];
  return row ? { ...who(row), set: row.set } : null;
}

/** An Undo of Archive can put a product straight back on the shop. */
const WENT_LIVE = sql`(${auditLogs.action} = 'product.published' or (${auditLogs.action} = 'product.restored' and ${auditLogs.details} ->> 'state' = 'published'))`;
const PUBLISHING = ['product.published', 'product.unpublished', 'product.archived', 'product.restored'] as const;

async function latest(tx: AuditTransaction, productId: string, condition: SQL) {
  const [row] = (await tx.execute(sql`
    select ${auditLogs.userId} as user_id, ${users.name} as by, ${auditLogs.createdAt} as created_at, ${WENT_LIVE} as went_live
    from ${auditLogs}
    left join ${users} on ${users.id} = ${auditLogs.userId}
    where ${ofProduct(productId)} and ${condition}
    order by ${version} desc
    limit 1
  `)) as unknown as (WhoRow & { went_live: boolean })[];
  return row ? { ...who(row), wentLive: row.went_live } : null;
}

/**
 * Who archived the product, or who published it since the screen's version. Undefined when a live
 * product was already live then, or `actorId` put it there: their own publishing does not stop their
 * save. An archived one has moved whoever archived it.
 */
export async function movedBy(
  tx: AuditTransaction,
  productId: string,
  state: 'draft' | 'published' | 'archived',
  seenVersion: number,
  actorId: string,
) {
  if (state === 'published') {
    const seen = await latest(tx, productId, sql`${auditLogs.action} in (${list(PUBLISHING)}) and ${version} <= ${seenVersion}`);
    if (seen?.wentLive) return undefined;
  }
  const entry = await latest(tx, productId, state === 'archived' ? sql`${auditLogs.action} = 'product.archived'` : WENT_LIVE);
  // Live with no record of going live: nothing to say it has moved.
  if (state === 'published' && (!entry || entry.userId === actorId)) return undefined;
  return { by: entry?.by ?? null, at: entry?.at ?? null };
}
