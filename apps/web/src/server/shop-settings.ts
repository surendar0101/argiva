import { getDb, shopSettings } from '@argiva/db';
import { and, eq, sql } from 'drizzle-orm';
import { cache } from 'react';
import { z } from 'zod';
import { checkWhatsapp } from '../lib/whatsapp-check';
import type { Viewer } from './auth/guard';
import { recordAudit } from './admin/audit';
import {
  defaultDeps,
  inTransaction,
  mayAttempt,
  refuse,
  requireActor,
  stop,
  takePricingLock,
  type PricingDeps,
  type PricingResult,
} from './admin/pricing-shared';

/**
 * The shop's own switches: for now, Ask on WhatsApp. One row (id 1); none until the Owner first
 * saves, which reads as off. The shop reads it with `getWhatsapp`, which never throws.
 */

const SETTINGS_ID = 1;

export interface ShopSettingsView {
  whatsappEnabled: boolean;
  /** Digits with the country code, kept while the link is off. */
  whatsappNumber: string | null;
  /** 0 until the first save. */
  version: number;
}

export interface WhatsappInput {
  enabled: boolean;
  /** As typed. Empty is allowed when turning the link off. */
  number: string;
  /** The version the person was looking at; 0 when nothing has been saved yet. */
  expectedVersion: number;
}

const DEFAULTS: ShopSettingsView = { whatsappEnabled: false, whatsappNumber: null, version: 0 };

const schema = z.object({ enabled: z.boolean(), number: z.string().max(100), expectedVersion: z.number().int().min(0) });

type Row = typeof shopSettings.$inferSelect;
const fromRow = (row: Row): ShopSettingsView => ({
  whatsappEnabled: row.whatsappEnabled,
  whatsappNumber: row.whatsappNumber,
  version: row.version,
});
const columns = (whatsappEnabled: boolean, whatsappNumber: string | null) => ({ whatsappEnabled, whatsappNumber });

/** For the Settings screen (after the permission check). Throws a plain error if it cannot be read. */
export async function getShopSettings(deps: PricingDeps = defaultDeps()): Promise<ShopSettingsView> {
  let row: Row | undefined;
  try {
    [row] = await deps.db.select().from(shopSettings).where(eq(shopSettings.id, SETTINGS_ID));
  } catch {
    throw new Error('The shop settings could not be read. Please try again.');
  }
  return row ? fromRow(row) : { ...DEFAULTS };
}

/** The number to offer to shoppers, or null when the link is off or cannot be read. Never throws. */
export async function readWhatsapp(deps: Pick<PricingDeps, 'db'> = { db: getDb() }): Promise<{ number: string } | null> {
  try {
    const [row] = await deps.db.select().from(shopSettings).where(eq(shopSettings.id, SETTINGS_ID));
    return row && row.whatsappEnabled && row.whatsappNumber ? { number: row.whatsappNumber } : null;
  } catch (error) {
    // Only an error name: messages can hold addresses. The shop renders without the link.
    console.error('shop settings: the WhatsApp setting could not be read', error instanceof Error ? error.name : 'unknown');
    return null;
  }
}

/** Once per request, however many parts of a page ask. Null when off. */
export const getWhatsapp = cache(() => readWhatsapp());

/** Saves the WhatsApp link. Owner only; on needs a number. A number that cannot be read is refused either way. */
export async function saveWhatsapp(
  viewer: Viewer,
  input: WhatsappInput,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ version: number }>> {
  if (!mayAttempt(viewer, 'settings.edit')) return refuse('forbidden');
  const parsed = schema.safeParse(input);
  if (!parsed.success) return refuse('invalid_details');
  const { enabled, expectedVersion } = parsed.data;
  const checked = checkWhatsapp(enabled, parsed.data.number);
  if (!checked.ok) return checked;
  const { number } = checked;

  return inTransaction<PricingResult<{ version: number }>>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'settings.edit');
    await takePricingLock(tx);
    const [row] = await tx.select().from(shopSettings).where(eq(shopSettings.id, SETTINGS_ID));
    if ((row?.version ?? 0) !== expectedVersion) stop('stale');
    const from = row ? JSON.stringify(columns(row.whatsappEnabled, row.whatsappNumber)) : null;
    const to = JSON.stringify(columns(enabled, number));
    if (from === to) stop('nothing_changed');
    const [saved] = row
      ? await tx
          .update(shopSettings)
          .set({ ...columns(enabled, number), version: sql`${shopSettings.version} + 1` })
          .where(and(eq(shopSettings.id, SETTINGS_ID), eq(shopSettings.version, expectedVersion)))
          .returning({ version: shopSettings.version })
      : await tx
          .insert(shopSettings)
          .values({ id: SETTINGS_ID, ...columns(enabled, number) })
          .onConflictDoNothing()
          .returning({ version: shopSettings.version });
    if (!saved) stop('stale');
    await recordAudit(tx, {
      userId: actor.id,
      action: 'whatsapp.saved',
      entityType: 'shop_settings',
      entityId: String(SETTINGS_ID),
      details: { version: saved.version, from, to },
    });
    return { ok: true, version: saved.version };
  });
}
