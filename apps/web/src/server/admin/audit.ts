import { auditLogs, type getDb } from '@argiva/db';

/**
 * The audit log (spec section 2): who did what to which record, add-only. This module only
 * inserts; nothing in the app updates or deletes audit rows. The History screen (history.ts) reads
 * it, read only: an Owner sees everything, a Manager prices, products and stock. A new action needs
 * a kind in lib/history-kinds.ts and a sentence in components/admin/history/describe.ts (both are
 * complete lists, so the compiler says so).
 */

type Database = ReturnType<typeof getDb>;
/** A transaction: the audit row is written in the same transaction as the change it records. */
export type AuditTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export type AuditAction =
  // Sign-in (auth.ts hooks)
  | 'sign_in.password'
  | 'sign_in.password_failed'
  | 'sign_in.google'
  | 'sign_in.google_refused'
  // Authenticator step (mfa.ts)
  | 'code.verified'
  | 'code.failed'
  // Changing one's own password (password.ts)
  | 'password.changed'
  | 'password.change_failed'
  // Staff changes by an Owner (staff.ts)
  | 'staff.added'
  | 'staff.role_changed'
  | 'staff.deactivated'
  | 'staff.reactivated'
  | 'staff.password_reset'
  | 'staff.authenticator_reset'
  // The owner command (owner-command.ts)
  | 'owner_command.owner_created'
  | 'owner_command.password_reset'
  | 'owner_command.authenticator_reset'
  // Categories, templates and settings (categories.ts, templates.ts, settings.ts)
  | 'category.saved'
  | 'template.saved'
  | 'settings.saved'
  // The shop's WhatsApp link (shop-settings.ts)
  | 'whatsapp.saved'
  // Size, occasion and style lists, and products (lists.ts, products.ts)
  | 'list.saved'
  | 'product.saved'
  | 'product.copied'
  | 'product.archived'
  | 'product.restored'
  | 'product.published'
  | 'product.unpublished'
  // Sizes, stock, pieces and the low-stock limit (stock.ts, pieces.ts)
  | 'stock.sizes_saved'
  | 'stock.quantity_changed'
  | 'stock.pieces_added'
  | 'stock.piece_changed'
  | 'stock.settings_saved'
  // Photos of products and pieces (photos.ts, photo-uploads.ts)
  | 'photo.added'
  | 'photo.replaced'
  | 'photo.reordered'
  | 'photo.removed'
  | 'photo.alt_changed'
  // Prices of sizes and pieces (prices.ts)
  | 'price.saved'
  // Offers on products, sizes and pieces (offers.ts)
  | 'offer.saved'
  | 'offer.removed'
  // Changes a Manager asks for (pricing-shared.ts, change-requests.ts)
  | 'change_request.created'
  | 'change_request.superseded'
  | 'change_request.approved'
  | 'change_request.rejected';

/** Plain values only, so nothing secret hides in a nested object. */
export type AuditDetails = Record<string, string | number | boolean | null>;

export interface AuditEntry {
  /** Who acted: the signed-in person, or null (the owner command, or nobody signed in yet). */
  userId: string | null;
  action: AuditAction;
  /** What kind of record, such as 'user'. */
  entityType: string;
  /** Which record. For a sign-in with an email nobody has, UNKNOWN_ENTITY (never the typed text). */
  entityId: string;
  details?: AuditDetails;
}

/** entityId for an attempt that names nobody we know (the typed text may be a password). */
export const UNKNOWN_ENTITY = 'unknown';

/** Detail keys that could hold a password, code, secret, token or hash; refused outright. */
const SECRET_KEY = /pass|code|secret|token|hash|otp|key/i;

export class AuditDetailsError extends Error {
  constructor(key: string) {
    super(`Audit details must not hold passwords, codes, secrets, tokens or hashes (key "${key}")`);
    this.name = 'AuditDetailsError';
  }
}

/** Adds one audit row inside the caller's transaction. If it fails, the transaction (and the change) fails. */
export async function recordAudit(tx: AuditTransaction, entry: AuditEntry): Promise<void> {
  const details = entry.details ?? null;
  if (details) {
    for (const [key, value] of Object.entries(details)) {
      if (SECRET_KEY.test(key)) throw new AuditDetailsError(key);
      if (value !== null && typeof value === 'object') throw new AuditDetailsError(key);
    }
  }
  await tx.insert(auditLogs).values({
    userId: entry.userId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    details,
  });
}

/**
 * For refusals (a wrong password or code): writes the row in a savepoint, so a failed audit write
 * never undoes the wrong-attempt count in the same transaction. Returns the error, if any; the
 * caller lets the transaction commit, then throws it, so the request still fails.
 */
export async function recordRefusalAudit(tx: AuditTransaction, entry: AuditEntry): Promise<Error | undefined> {
  try {
    await tx.transaction((savepoint) => recordAudit(savepoint, entry));
    return undefined;
  } catch (error) {
    return error instanceof Error ? error : new Error('The audit entry could not be written', { cause: error });
  }
}
