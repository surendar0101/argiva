// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
import { closeDb, getDb, rateLimits, sessions, users } from '@argiva/db';
import { eq, like, sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { ACTION_LIMITS, allowAction, allowActionFor } from './action-limits';

const db = getDb();
let counter = 0;

afterAll(async () => {
  await closeDb();
});

async function person(sessionCount = 1) {
  const n = ++counter;
  const [user] = await db.insert(users).values({ email: `limit-${n}-${Date.now()}@example.test`, name: 'Limit', role: 'owner' }).returning();
  const tokens = Array.from({ length: sessionCount }, (_, index) => `limit-token-${n}-${index}-${Date.now()}`);
  for (const token of tokens) {
    await db.insert(sessions).values({ token, userId: user!.id, expiresAt: new Date(Date.now() + 60_000) });
  }
  return { id: user!.id, tokens };
}

describe('allowAction', () => {
  it('stores when the window ends, so the library’s clean-up of rows a minute old never drops a running one', async () => {
    const { id, tokens } = await person();
    expect(await allowAction('upload', tokens[0]!)).toBe(true);
    const [row] = await db
      .select({ ahead: sql<number>`${rateLimits.lastRequest} - (extract(epoch from clock_timestamp()) * 1000)::bigint` })
      .from(rateLimits)
      .where(eq(rateLimits.key, `admin-action:upload:${id}`));
    expect(Number(row!.ahead)).toBeGreaterThan(ACTION_LIMITS.upload.windowSeconds * 1000 - 5_000);
  });

  it('allows 30 photo uploads per person in 10 minutes', () => {
    expect(ACTION_LIMITS.upload).toEqual({ max: 30, windowSeconds: 600 });
  });

  it('counts by person id as well as by session', async () => {
    const { id, tokens } = await person();
    for (let i = 0; i < ACTION_LIMITS.upload.max; i++) expect(await allowActionFor('upload', id)).toBe(true);
    expect(await allowActionFor('upload', id)).toBe(false);
    expect(await allowAction('upload', tokens[0]!)).toBe(false);
  });

  it.each(['code', 'enrol', 'password', 'upload'] as const)('%s: allows the limit and then refuses', async (kind) => {
    const { tokens } = await person();
    for (let i = 0; i < ACTION_LIMITS[kind].max; i++) expect(await allowAction(kind, tokens[0]!)).toBe(true);
    expect(await allowAction(kind, tokens[0]!)).toBe(false);
    expect(await allowAction(kind, tokens[0]!)).toBe(false);
  });

  it('counts per person, across their sessions, and apart for each kind', async () => {
    const first = await person(2);
    const second = await person();
    for (let i = 0; i < ACTION_LIMITS.code.max; i++) await allowAction('code', first.tokens[0]!);
    expect(await allowAction('code', first.tokens[1]!)).toBe(false);
    expect(await allowAction('password', first.tokens[1]!)).toBe(true);
    expect(await allowAction('code', second.tokens[0]!)).toBe(true);
  });

  it('allows exactly the limit when many arrive at once', async () => {
    const { tokens } = await person();
    const results = await Promise.all(Array.from({ length: 30 }, () => allowAction('code', tokens[0]!)));
    expect(results.filter(Boolean)).toHaveLength(ACTION_LIMITS.code.max);
  });

  it('starts again after the window, and refusals do not push it back', async () => {
    const { id, tokens } = await person();
    for (let i = 0; i <= ACTION_LIMITS.code.max + 3; i++) await allowAction('code', tokens[0]!);
    await db
      .update(rateLimits)
      .set({ lastRequest: sql`${rateLimits.lastRequest} - ${ACTION_LIMITS.code.windowSeconds * 1000}` })
      .where(eq(rateLimits.key, `admin-action:code:${id}`));
    expect(await allowAction('code', tokens[0]!)).toBe(true);
    const [row] = await db.select().from(rateLimits).where(like(rateLimits.key, `%${id}`));
    expect(row!.count).toBe(1);
  });

  it('counts nothing for a session that does not exist; the action itself refuses it', async () => {
    const before = await db.select().from(rateLimits);
    expect(await allowAction('code', 'no-such-token')).toBe(true);
    expect(await db.select().from(rateLimits)).toHaveLength(before.length);
  });
});
