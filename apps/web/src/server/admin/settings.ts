import { pricingSettings, roundingModeEnum } from '@argiva/db';
import type { Reader } from './read';
import type { GstSetting, RoundingRule } from '@argiva/pricing';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { MAX_GST_BASIS_POINTS, MAX_GST_NUMBER_LENGTH, PLAIN_TEXT } from '../../lib/pricing-limits';
import type { Viewer } from '../auth/guard';
import { recordAudit } from './audit';
import {
  defaultDeps,
  inTransaction,
  mayAttempt,
  refusalFor,
  refuse,
  requireActor,
  stop,
  takePricingLock,
  type PricingDeps,
  type PricingResult,
} from './pricing-shared';

/**
 * Rounding and GST. Owner only. There is at most one row, and none until the Owner first saves;
 * until then the defaults apply and the version is 0.
 */

const SETTINGS_ID = 1;

export interface CurrentPricingSettings {
  rounding: RoundingRule;
  gst: GstSetting;
  gstNumber: string | null;
  version: number;
}

export interface SettingsInput {
  rounding: RoundingRule;
  gst: GstSetting;
  gstNumber: string | null;
  /** The version the person was looking at; 0 when nothing has been saved yet. */
  expectedVersion: number;
}

/** The same defaults as the table's columns. */
const DEFAULTS: CurrentPricingSettings = {
  rounding: { stepPaise: 100, mode: 'nearest' },
  gst: { enabled: false, rateBasisPoints: 300 },
  gstNumber: null,
  version: 0,
};

const schema = z.object({
  rounding: z.object({
    stepPaise: z.union([z.literal(100), z.literal(1000), z.literal(5000)]),
    mode: z.enum(roundingModeEnum),
  }),
  gst: z.object({ enabled: z.boolean(), rateBasisPoints: z.number().int().min(0).max(MAX_GST_BASIS_POINTS) }),
  gstNumber: z
    .string()
    .transform((text) => text.trim())
    .pipe(z.string().max(MAX_GST_NUMBER_LENGTH).regex(PLAIN_TEXT))
    .transform((text) => text || null)
    .nullable(),
  expectedVersion: z.number().int().min(0),
});

type Row = typeof pricingSettings.$inferSelect;

const fromRow = (row: Row): CurrentPricingSettings => ({
  rounding: { stepPaise: row.roundingStepPaise, mode: row.roundingMode },
  gst: { enabled: row.gstEnabled, rateBasisPoints: row.gstRateBasisPoints },
  gstNumber: row.gstNumber,
  version: row.version,
});

/** The settings as stored, always with the same fields in the same order. */
const columns = (settings: Omit<CurrentPricingSettings, 'version'>) => ({
  roundingStepPaise: settings.rounding.stepPaise,
  roundingMode: settings.rounding.mode,
  gstEnabled: settings.gst.enabled,
  gstRateBasisPoints: settings.gst.rateBasisPoints,
  gstNumber: settings.gstNumber,
});

/**
 * The settings in force. Callers that serve a person must check their permission first
 * (`requireAdmin`). Throws a plain error if they cannot be read: guessing could price wrongly.
 */
export async function getPricingSettings(deps: PricingDeps = defaultDeps()): Promise<CurrentPricingSettings> {
  let row: Row | undefined;
  try {
    [row] = await deps.db.select().from(pricingSettings).where(eq(pricingSettings.id, SETTINGS_ID));
  } catch {
    throw new Error('The pricing settings could not be read. Please try again.');
  }
  return row ? fromRow(row) : structuredClone(DEFAULTS);
}

/** The settings in force, read inside the caller's transaction. */
export async function settingsIn(tx: Reader): Promise<CurrentPricingSettings> {
  const [row] = await tx.select().from(pricingSettings).where(eq(pricingSettings.id, SETTINGS_ID));
  return row ? fromRow(row) : structuredClone(DEFAULTS);
}

/** Saves rounding and GST at once. Owner only; switching GST on needs a GST number. */
export async function saveSettings(
  viewer: Viewer,
  input: SettingsInput,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ version: number }>> {
  if (!mayAttempt(viewer, 'settings.edit')) return refuse('forbidden');
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return refusalFor(parsed.error, {
      rounding: 'invalid_rounding',
      gst: parsed.error.issues[0]?.path[1] === 'rateBasisPoints' ? 'invalid_gst_rate' : 'invalid_gst',
      gstNumber: 'invalid_gst_number',
    });
  }
  const { expectedVersion, ...next } = parsed.data;
  if (next.gst.enabled && !next.gstNumber) return refuse('gst_number_required');

  return inTransaction<PricingResult<{ version: number }>>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'settings.edit');
    await takePricingLock(tx);
    const [row] = await tx.select().from(pricingSettings).where(eq(pricingSettings.id, SETTINGS_ID));
    if ((row?.version ?? 0) !== expectedVersion) stop('stale');
    const from = row ? JSON.stringify(columns(fromRow(row))) : null;
    const to = JSON.stringify(columns(next));
    if (from === to) stop('nothing_changed');
    const [saved] = row
      ? await tx
          .update(pricingSettings)
          .set({ ...columns(next), version: sql`${pricingSettings.version} + 1` })
          .where(and(eq(pricingSettings.id, SETTINGS_ID), eq(pricingSettings.version, expectedVersion)))
          .returning({ version: pricingSettings.version })
      : await tx
          .insert(pricingSettings)
          .values({ id: SETTINGS_ID, ...columns(next) })
          .onConflictDoNothing()
          .returning({ version: pricingSettings.version });
    if (!saved) stop('stale');
    await recordAudit(tx, {
      userId: actor.id,
      action: 'settings.saved',
      entityType: 'pricing_settings',
      entityId: String(SETTINGS_ID),
      details: { version: saved.version, from, to },
    });
    return { ok: true, version: saved.version };
  });
}
