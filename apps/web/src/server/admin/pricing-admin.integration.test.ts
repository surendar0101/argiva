// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
import {
  auditLogs,
  changeRequests,
  chargeTemplates,
  closeDb,
  getDb,
  pricingSettings,
  silverCategories,
  silverRateHistory,
  users,
  type UserRole,
} from '@argiva/db';
import type { ChargeLine } from '@argiva/pricing';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Viewer } from '../auth/guard';
import { listCategories, saveCategory, type CategoryDraft } from './categories';
import { decideRequest, listPendingRequests } from './change-requests';
import { getPricingSettings, saveSettings, type SettingsInput } from './settings';
import { listTemplates, saveTemplate, type TemplateDraft } from './templates';

const db = getDb();

type Result = { ok: boolean; reason?: string; message?: string };
function ok<T extends Result>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`refused: ${result.reason} (${result.message})`);
  return result as Extract<T, { ok: true }>;
}

let counter = 0;
const unique = (label: string) => `${label} ${++counter}`;

async function addPerson(role: UserRole, options: { active?: boolean; mustChangePassword?: boolean } = {}): Promise<Viewer> {
  const [user] = await db
    .insert(users)
    .values({
      email: `pricing-${role}-${++counter}@example.test`,
      name: `Pricing ${role}`,
      role,
      active: options.active ?? true,
      mustChangePassword: options.mustChangePassword ?? false,
    })
    .returning();
  return { id: user!.id, name: user!.name, email: user!.email, role: role as Viewer['role'] };
}

const lines = (): ChargeLine[] => [
  { id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true },
  { id: 'making', name: 'Making charge', basis: 'per_gram', value: 2000, customerVisible: false },
];

const category = (over: Partial<CategoryDraft> = {}): CategoryDraft => ({
  name: unique('Hand-made'),
  ratePaisePerGram: 10000,
  purity: '92.5',
  purityVerified: false,
  finish: 'plain',
  lines: lines(),
  active: true,
  ...over,
});

const template = (over: Partial<TemplateDraft> = {}): TemplateDraft => ({
  name: unique('Usual charges'),
  lines: lines(),
  active: true,
  ...over,
});

const settings = (over: Partial<SettingsInput> = {}): SettingsInput => ({
  rounding: { stepPaise: 1000, mode: 'up' },
  gst: { enabled: false, rateBasisPoints: 300 },
  gstNumber: null,
  expectedVersion: 0,
  ...over,
});

const categoryRow = async (id: string) => (await db.select().from(silverCategories).where(eq(silverCategories.id, id)))[0]!;
const templateRow = async (id: string) => (await db.select().from(chargeTemplates).where(eq(chargeTemplates.id, id)))[0]!;
const requestRow = async (id: string) => (await db.select().from(changeRequests).where(eq(changeRequests.id, id)))[0]!;
const historyOf = (categoryId: string) =>
  db.select().from(silverRateHistory).where(eq(silverRateHistory.categoryId, categoryId)).orderBy(asc(silverRateHistory.changedAt));
const auditFor = (entityId: string) =>
  db.select().from(auditLogs).where(eq(auditLogs.entityId, entityId)).orderBy(asc(auditLogs.createdAt));
const actionsFor = async (entityId: string) => (await auditFor(entityId)).map((row) => row.action);
const pendingRows = () => db.select().from(changeRequests).where(eq(changeRequests.status, 'pending'));

/** Everything the pricing services may write, to prove a refusal wrote nothing. */
async function snapshot() {
  return {
    categories: await db.select().from(silverCategories).orderBy(asc(silverCategories.id)),
    history: await db.select().from(silverRateHistory).orderBy(asc(silverRateHistory.id)),
    templates: await db.select().from(chargeTemplates).orderBy(asc(chargeTemplates.id)),
    settings: await db.select().from(pricingSettings),
    requests: await db.select().from(changeRequests).orderBy(asc(changeRequests.id)),
    audit: (await db.select({ n: sql<number>`count(*)::int` }).from(auditLogs))[0]!.n,
  };
}

/** A category made by the Owner, ready to be changed. */
async function existingCategory(owner: Viewer, over: Partial<CategoryDraft> = {}) {
  const draft = category(over);
  const saved = ok(await saveCategory(owner, draft));
  if (saved.status !== 'applied') throw new Error('not applied');
  return { draft, id: saved.id, version: saved.version };
}

async function requestedChange(manager: Viewer, draft: Parameters<typeof saveCategory>[1]): Promise<string> {
  const result = ok(await saveCategory(manager, draft));
  if (result.status !== 'requested') throw new Error('not requested');
  return result.requestId;
}

/**
 * Starts `act` while another transaction holds what `hold` wrote or locked, checks that it waits,
 * then lets the holder commit and returns the result.
 */
async function whileHeld<T>(hold: (holder: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<unknown>, act: () => Promise<T>) {
  let done = false;
  let doneBeforeRelease = true;
  let pending: Promise<T> | undefined;
  await db.transaction(async (holder) => {
    await hold(holder);
    pending = act().then((result) => {
      done = true;
      return result;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    doneBeforeRelease = done;
  });
  expect(doneBeforeRelease).toBe(false);
  return pending!;
}

let owner: Viewer;
let manager: Viewer;
let editor: Viewer;
/** What the tables held before any test ran: the migrations must not pre-fill them. */
let atStart: Awaited<ReturnType<typeof snapshot>>;
let settingsAtStart: Awaited<ReturnType<typeof getPricingSettings>>;

beforeAll(async () => {
  atStart = await snapshot();
  settingsAtStart = await getPricingSettings();
  owner = await addPerson('owner');
  manager = await addPerson('manager');
  editor = await addPerson('catalog_editor');
  // Lets a test make the audit write fail for one action.
  await db.execute(sql`create table if not exists test_pricing_audit_failures (action text primary key)`);
  await db.execute(sql`
    create or replace function test_refuse_pricing_audit() returns trigger language plpgsql as $$
    begin
      if exists (select 1 from test_pricing_audit_failures where action = new.action) then
        raise exception 'audit write refused by the test';
      end if;
      return new;
    end $$`);
  await db.execute(sql`drop trigger if exists test_refuse_pricing_audit on audit_logs`);
  await db.execute(
    sql`create trigger test_refuse_pricing_audit before insert on audit_logs for each row execute function test_refuse_pricing_audit()`,
  );
});

beforeEach(async () => {
  await db.execute(sql`delete from test_pricing_audit_failures`);
  await db.delete(changeRequests);
  await db.delete(silverRateHistory);
  await db.delete(silverCategories);
  await db.delete(chargeTemplates);
  await db.delete(pricingSettings);
});

afterAll(async () => {
  await db.execute(sql`drop trigger if exists test_refuse_pricing_audit on audit_logs`);
  await closeDb();
});

describe('nothing is pre-filled', () => {
  it('starts with no categories, templates, settings or requests', () => {
    expect(atStart).toMatchObject({ categories: [], history: [], templates: [], settings: [], requests: [] });
  });

  it('gives the default settings, version 0, when none have been saved, without writing a row', async () => {
    const defaults = { rounding: { stepPaise: 100, mode: 'nearest' }, gst: { enabled: false, rateBasisPoints: 300 }, gstNumber: null, version: 0 };
    expect(settingsAtStart).toEqual(defaults);
    expect(await getPricingSettings()).toEqual(defaults);
    expect(await db.select().from(pricingSettings)).toHaveLength(0);
  });

  it('uses the same defaults as the database table', async () => {
    await db.insert(pricingSettings).values({});
    const { version, ...fromTable } = await getPricingSettings();
    expect(version).toBe(1);
    expect({ ...fromTable, version: 0 }).toEqual(settingsAtStart);
  });
});

describe('the Owner saves categories at once', () => {
  it('creates a category, records its first rate and audits it', async () => {
    const result = ok(await saveCategory(owner, category({ name: '  Hand-made 92.5  ' })));
    expect(result).toMatchObject({ status: 'applied', version: 1 });
    if (result.status !== 'applied') return;
    expect(await categoryRow(result.id)).toMatchObject({
      name: 'Hand-made 92.5',
      ratePaisePerGram: 10000,
      purity: '92.5',
      purityVerified: false,
      finish: 'plain',
      lines: lines(),
      active: true,
      version: 1,
    });
    const history = await historyOf(result.id);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ oldRatePaisePerGram: null, newRatePaisePerGram: 10000, changedBy: owner.id });
    expect(history[0]!.changedAt).toBeInstanceOf(Date);
    const audit = await auditFor(result.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ userId: owner.id, action: 'category.saved', entityType: 'silver_category' });
    expect(audit[0]!.details).toMatchObject({ created: true, version: 1, from: null });
    expect(await db.select().from(changeRequests)).toHaveLength(0);
  });

  it('changes the rate, bumps the version and records old, new, who and when', async () => {
    const { draft, id } = await existingCategory(owner);
    const second = await addPerson('owner');
    const result = ok(await saveCategory(second, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 11000 }));
    expect(result).toEqual({ ok: true, status: 'applied', id, version: 2 });
    expect(await categoryRow(id)).toMatchObject({ ratePaisePerGram: 11000, version: 2 });
    const history = await historyOf(id);
    expect(history).toHaveLength(2);
    expect(history[1]).toMatchObject({ oldRatePaisePerGram: 10000, newRatePaisePerGram: 11000, changedBy: second.id });
    expect(history[1]!.changedAt.getTime()).toBeGreaterThanOrEqual(history[0]!.changedAt.getTime());
    const audit = (await auditFor(id))[1]!;
    expect(audit).toMatchObject({ userId: second.id, action: 'category.saved' });
    const details = audit.details as { from: string; to: string; created: boolean; version: number };
    expect(details).toMatchObject({ created: false, version: 2 });
    expect(JSON.parse(details.from)).toMatchObject({ ratePaisePerGram: 10000 });
    expect(JSON.parse(details.to)).toMatchObject({ ratePaisePerGram: 11000 });
  });

  it('keeps no rate history entry when the rate is unchanged, but still bumps the version', async () => {
    const { draft, id } = await existingCategory(owner);
    ok(await saveCategory(owner, { ...draft, id, expectedVersion: 1, finish: 'oxidised' }));
    expect(await categoryRow(id)).toMatchObject({ finish: 'oxidised', version: 2 });
    expect(await historyOf(id)).toHaveLength(1);
  });

  it('deactivates and reactivates a category without deleting it or its history', async () => {
    const { draft, id } = await existingCategory(owner);
    ok(await saveCategory(owner, { ...draft, id, expectedVersion: 1, active: false }));
    expect(await categoryRow(id)).toMatchObject({ active: false, version: 2 });
    expect(await historyOf(id)).toHaveLength(1);
    const listed = ok(await listCategories(editor)).categories;
    expect(listed).toEqual([expect.objectContaining({ id, active: false })]);
    ok(await saveCategory(owner, { ...draft, id, expectedVersion: 2, active: true }));
    expect(await categoryRow(id)).toMatchObject({ active: true, version: 3 });
  });

  it('refuses an out-of-date version, a missing version and an unknown id, changing nothing', async () => {
    const { draft, id } = await existingCategory(owner);
    ok(await saveCategory(owner, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 11000 }));
    const before = await snapshot();
    expect(await saveCategory(owner, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 })).toMatchObject({ ok: false, reason: 'stale' });
    expect(await saveCategory(owner, { ...draft, id })).toMatchObject({ ok: false, reason: 'invalid_details' });
    for (const unknown of ['00000000-0000-4000-8000-000000000000', 'not-an-id', "'; drop table users; --"]) {
      expect(await saveCategory(owner, { ...draft, id: unknown, expectedVersion: 1 })).toMatchObject({ ok: false, reason: 'not_found' });
    }
    expect(await snapshot()).toEqual(before);
  });

  it('refuses a save that changes nothing, from the Owner or a Manager', async () => {
    const { draft, id } = await existingCategory(owner);
    const before = await snapshot();
    for (const viewer of [owner, manager]) {
      expect(await saveCategory(viewer, { ...draft, name: ` ${draft.name} `, id, expectedVersion: 1 })).toMatchObject({
        ok: false,
        reason: 'nothing_changed',
      });
    }
    expect(await snapshot()).toEqual(before);
  });

  it('lists categories by name with their version', async () => {
    await existingCategory(owner, { name: 'b silver' });
    await existingCategory(owner, { name: 'A silver' });
    const listed = ok(await listCategories(manager)).categories;
    expect(listed.map((item) => item.name)).toEqual(['A silver', 'b silver']);
    expect(listed[0]).toMatchObject({ version: 1, ratePaisePerGram: 10000, lines: lines() });
  });
});

describe('a Manager only asks', () => {
  it('creates a request holding old and new values and changes nothing', async () => {
    const { draft, id } = await existingCategory(owner);
    const before = await categoryRow(id);
    const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    expect(await categoryRow(id)).toEqual(before);
    expect(await historyOf(id)).toHaveLength(1);
    expect(await requestRow(requestId)).toMatchObject({
      targetType: 'silver_category',
      targetId: id,
      baseVersion: 1,
      status: 'pending',
      requestedBy: manager.id,
      decidedBy: null,
      before: { ...draft },
      after: { ...draft, ratePaisePerGram: 12000 },
    });
    expect(await auditFor(requestId)).toEqual([expect.objectContaining({ userId: manager.id, action: 'change_request.created' })]);
    expect(await actionsFor(id)).toEqual(['category.saved']);
  });

  it('asks for a new category without creating it', async () => {
    const draft = category();
    const requestId = await requestedChange(manager, draft);
    expect(await db.select().from(silverCategories)).toHaveLength(0);
    expect(await db.select().from(silverRateHistory)).toHaveLength(0);
    expect(await requestRow(requestId)).toMatchObject({ targetId: null, baseVersion: 0, before: null, after: draft });
  });

  it('refuses a request made from an out-of-date version', async () => {
    const { draft, id } = await existingCategory(owner);
    ok(await saveCategory(owner, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 11000 }));
    const before = await snapshot();
    expect(await saveCategory(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 })).toMatchObject({
      ok: false,
      reason: 'stale',
    });
    expect(await snapshot()).toEqual(before);
  });

  it('replaces an older pending request for the same item, and only that item', async () => {
    const { draft, id } = await existingCategory(owner);
    const other = await existingCategory(owner);
    const first = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    const untouched = await requestedChange(manager, { ...other.draft, id: other.id, expectedVersion: 1, ratePaisePerGram: 12000 });
    const second = await requestedChange(await addPerson('manager'), { ...draft, id, expectedVersion: 1, ratePaisePerGram: 13000 });
    expect(await requestRow(first)).toMatchObject({ status: 'superseded', decidedBy: null });
    expect((await requestRow(first)).decidedAt).toBeInstanceOf(Date);
    expect(await requestRow(second)).toMatchObject({ status: 'pending' });
    expect(await requestRow(untouched)).toMatchObject({ status: 'pending' });
    expect(await actionsFor(first)).toEqual(['change_request.created', 'change_request.superseded']);
    expect(await decideRequest(owner, first, 'approve')).toMatchObject({ ok: false, reason: 'superseded' });
    expect(await categoryRow(id)).toMatchObject({ ratePaisePerGram: 10000, version: 1 });
  });

  it('lists pending requests with who asked, old and new values and whether they are out of date', async () => {
    const { draft, id } = await existingCategory(owner);
    const edit = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    const fresh = category();
    const creation = await requestedChange(manager, fresh);
    const listed = ok(await listPendingRequests(owner)).requests;
    expect(listed.map((request) => request.id)).toEqual([edit, creation]);
    expect(listed[0]).toEqual({
      id: edit,
      targetType: 'silver_category',
      targetId: id,
      batchId: null,
      name: draft.name,
      before: draft,
      after: { ...draft, ratePaisePerGram: 12000 },
      requestedBy: { id: manager.id, name: manager.name },
      createdAt: expect.any(Date) as Date,
      stale: false,
      nameTaken: false,
    });
    expect(listed[1]).toMatchObject({ targetId: null, before: null, after: fresh, stale: false });
    expect(ok(await listPendingRequests(manager)).requests).toHaveLength(2);
    ok(await saveCategory(owner, { ...draft, id, expectedVersion: 1, finish: 'rose_gold' }));
    expect(ok(await listPendingRequests(owner)).requests.map((request) => request.stale)).toEqual([true, false]);
  });
});

describe('the Owner decides', () => {
  it('approving applies the change, records history and audits both the decision and the change', async () => {
    const { draft, id } = await existingCategory(owner);
    const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    const result = await decideRequest(owner, requestId, 'approve', '  Matches the market  ');
    expect(result).toEqual({ ok: true, status: 'approved', targetType: 'silver_category', targetId: id, version: 2 });
    expect(await categoryRow(id)).toMatchObject({ ratePaisePerGram: 12000, version: 2 });
    expect((await historyOf(id))[1]).toMatchObject({ oldRatePaisePerGram: 10000, newRatePaisePerGram: 12000, changedBy: owner.id });
    expect(await requestRow(requestId)).toMatchObject({ status: 'approved', decidedBy: owner.id, note: 'Matches the market' });
    expect((await requestRow(requestId)).decidedAt).toBeInstanceOf(Date);
    const decision = (await auditFor(requestId)).at(-1)!;
    expect(decision).toMatchObject({ userId: owner.id, action: 'change_request.approved' });
    expect(decision.details).toMatchObject({ note: 'Matches the market', itemId: id });
    const change = (await auditFor(id)).at(-1)!;
    expect(change).toMatchObject({ userId: owner.id, action: 'category.saved' });
    expect(change.details).toMatchObject({ requestId, requestedBy: manager.id });
  });

  it('approving a new category creates it with its first rate', async () => {
    const draft = category();
    const requestId = await requestedChange(manager, draft);
    const result = ok(await decideRequest(owner, requestId, 'approve'));
    if (result.status !== 'approved') throw new Error('not approved');
    expect(await categoryRow(result.targetId)).toMatchObject({ ...draft, version: 1 });
    expect(await historyOf(result.targetId)).toEqual([
      expect.objectContaining({ oldRatePaisePerGram: null, newRatePaisePerGram: 10000, changedBy: owner.id }),
    ]);
    expect(await requestRow(requestId)).toMatchObject({ status: 'approved', note: null });
  });

  it('rejecting keeps everything as it was and stores the note', async () => {
    const { draft, id } = await existingCategory(owner);
    const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    const before = await categoryRow(id);
    expect(await decideRequest(owner, requestId, 'reject', 'Too high')).toEqual({ ok: true, status: 'rejected' });
    expect(await categoryRow(id)).toEqual(before);
    expect(await historyOf(id)).toHaveLength(1);
    expect(await requestRow(requestId)).toMatchObject({ status: 'rejected', decidedBy: owner.id, note: 'Too high' });
    expect((await auditFor(requestId)).at(-1)).toMatchObject({ userId: owner.id, action: 'change_request.rejected' });
    for (const decision of ['approve', 'reject'] as const) {
      expect(await decideRequest(owner, requestId, decision)).toMatchObject({ ok: false, reason: 'already_decided' });
    }
    expect(await categoryRow(id)).toEqual(before);
  });

  it('refuses to approve a request whose item has changed since, overwriting nothing (Review Focus 2)', async () => {
    const { draft, id } = await existingCategory(owner);
    const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    ok(await saveCategory(owner, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 11000 }));
    const before = await snapshot();
    const refused = await decideRequest(owner, requestId, 'approve');
    expect(refused).toMatchObject({ ok: false, reason: 'stale' });
    expect(await snapshot()).toEqual(before);
    expect(await categoryRow(id)).toMatchObject({ ratePaisePerGram: 11000, version: 2 });
    // It stays waiting, so the Owner can reject it.
    ok(await decideRequest(owner, requestId, 'reject'));
  });

  it('refuses unknown requests, unknown decisions and bad notes', async () => {
    const requestId = await requestedChange(manager, category());
    const before = await snapshot();
    for (const unknown of ['00000000-0000-4000-8000-000000000000', 'nope']) {
      expect(await decideRequest(owner, unknown, 'approve')).toMatchObject({ ok: false, reason: 'not_found' });
    }
    for (const decision of ['approved', '', undefined, true]) {
      expect(await decideRequest(owner, requestId, decision as never)).toMatchObject({ ok: false, reason: 'invalid_decision' });
    }
    for (const note of ['x'.repeat(501), 'bad\u0000note', 42]) {
      expect(await decideRequest(owner, requestId, 'reject', note as never)).toMatchObject({ ok: false, reason: 'invalid_note' });
    }
    expect(await snapshot()).toEqual(before);
    ok(await decideRequest(owner, requestId, 'reject', `Line one\nline two ${'x'.repeat(400)}`));
  });

  it('checks the stored values again before applying them', async () => {
    const requestId = await requestedChange(manager, category());
    await db.update(changeRequests).set({ after: { ...category(), ratePaisePerGram: -1 } }).where(eq(changeRequests.id, requestId));
    expect(await decideRequest(owner, requestId, 'approve')).toMatchObject({ ok: false, reason: 'invalid_rate' });
    expect(await db.select().from(silverCategories)).toHaveLength(0);
    expect(await requestRow(requestId)).toMatchObject({ status: 'pending' });
  });
});

describe('a Manager saves the current values while a request is waiting', () => {
  it('withdraws the waiting request, audits it and creates no new one', async () => {
    const { draft, id } = await existingCategory(owner);
    const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    const before = await categoryRow(id);
    expect(await saveCategory(manager, { ...draft, id, expectedVersion: 1 })).toEqual({ ok: true, status: 'withdrawn', requestId });
    expect(await requestRow(requestId)).toMatchObject({ status: 'superseded', decidedBy: null });
    expect((await requestRow(requestId)).decidedAt).toBeInstanceOf(Date);
    expect(await pendingRows()).toHaveLength(0);
    expect(await db.select().from(changeRequests)).toHaveLength(1);
    expect(await categoryRow(id)).toEqual(before);
    const audit = await auditFor(requestId);
    expect(audit.map((row) => row.action)).toEqual(['change_request.created', 'change_request.superseded']);
    expect(audit[1]).toMatchObject({ userId: manager.id, details: { replacedBy: null, targetType: 'silver_category', itemId: id } });
    expect(await decideRequest(owner, requestId, 'approve')).toMatchObject({ ok: false, reason: 'superseded' });
    // With nothing waiting any more, the same save is refused as before.
    expect(await saveCategory(manager, { ...draft, id, expectedVersion: 1 })).toEqual({
      ok: false,
      reason: 'nothing_changed',
      message: 'Nothing has changed, so there is nothing to save.',
    });
  });

  it.each(['category', 'template'] as const)('never withdraws a request someone else asked for (%s)', async (what) => {
    const draft = what === 'category' ? category() : template();
    const save = (viewer: Viewer, input: object) =>
      what === 'category' ? saveCategory(viewer, input as CategoryDraft) : saveTemplate(viewer, input as TemplateDraft);
    const saved = ok(await save(owner, draft));
    if (saved.status !== 'applied') throw new Error('not applied');
    const current = { ...draft, id: saved.id, expectedVersion: 1 };
    const asked = ok(await save(manager, { ...current, active: false }));
    if (asked.status !== 'requested') throw new Error('not requested');
    const other = await addPerson('manager');
    const before = await snapshot();

    expect(await save(other, current)).toEqual({
      ok: false,
      reason: 'nothing_changed',
      message: 'Nothing has changed, so there is nothing to save. Another request for this is still waiting for the Owner.',
    });
    expect(await snapshot()).toEqual(before);
    expect(await requestRow(asked.requestId)).toMatchObject({ status: 'pending', requestedBy: manager.id });
    expect((await auditFor(asked.requestId)).map((row) => row.action)).toEqual(['change_request.created']);
    // The person who asked can still take it back.
    expect(await save(manager, current)).toEqual({ ok: true, status: 'withdrawn', requestId: asked.requestId });
  });

  it('still lets a save with different values replace someone else’s request', async () => {
    const { draft, id } = await existingCategory(owner);
    const first = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    const other = await addPerson('manager');
    const second = await requestedChange(other, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 13000 });
    expect(await requestRow(first)).toMatchObject({ status: 'superseded' });
    expect(await requestRow(second)).toMatchObject({ status: 'pending', requestedBy: other.id });
  });

  it('does the same for a template', async () => {
    const draft = template();
    const saved = ok(await saveTemplate(owner, draft));
    if (saved.status !== 'applied') throw new Error('not applied');
    const asked = ok(await saveTemplate(manager, { ...draft, id: saved.id, expectedVersion: 1, active: false }));
    if (asked.status !== 'requested') throw new Error('not requested');
    expect(await saveTemplate(manager, { ...draft, id: saved.id, expectedVersion: 1 })).toEqual({
      ok: true,
      status: 'withdrawn',
      requestId: asked.requestId,
    });
    expect(await pendingRows()).toHaveLength(0);
  });

  it('leaves another item’s request alone, and still refuses an out-of-date screen', async () => {
    const { draft, id } = await existingCategory(owner);
    const other = await existingCategory(owner);
    await requestedChange(manager, { ...other.draft, id: other.id, expectedVersion: 1, ratePaisePerGram: 12000 });
    expect(await saveCategory(manager, { ...draft, id, expectedVersion: 1 })).toMatchObject({ ok: false, reason: 'nothing_changed' });
    await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    expect(await saveCategory(manager, { ...draft, id, expectedVersion: 7 })).toMatchObject({ ok: false, reason: 'stale' });
    expect(await pendingRows()).toHaveLength(2);
  });

  it('does not let an Owner or a Catalog Editor withdraw it that way', async () => {
    const { draft, id } = await existingCategory(owner);
    const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    expect(await saveCategory(owner, { ...draft, id, expectedVersion: 1 })).toMatchObject({ ok: false, reason: 'nothing_changed' });
    expect(await saveCategory(editor, { ...draft, id, expectedVersion: 1 })).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await requestRow(requestId)).toMatchObject({ status: 'pending' });
  });

  it('keeps the request waiting if the audit entry cannot be written', async () => {
    const { draft, id } = await existingCategory(owner);
    const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    await db.execute(sql`insert into test_pricing_audit_failures values ('change_request.superseded')`);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await saveCategory(manager, { ...draft, id, expectedVersion: 1 })).toMatchObject({ ok: false, reason: 'unavailable' });
    log.mockRestore();
    expect(await requestRow(requestId)).toMatchObject({ status: 'pending' });
  });
});

describe('a new request for something new replaces a waiting one with the same name', () => {
  it('ignores capital letters and surrounding spaces, and audits it', async () => {
    const first = await requestedChange(manager, category({ name: 'Antique Work' }));
    const unrelated = await requestedChange(manager, category({ name: 'Antique' }));
    const second = await requestedChange(await addPerson('manager'), category({ name: '  ANTIQUE work ' }));
    expect(await requestRow(first)).toMatchObject({ status: 'superseded', decidedBy: null });
    expect(await requestRow(unrelated)).toMatchObject({ status: 'pending' });
    expect(await requestRow(second)).toMatchObject({ status: 'pending' });
    const audit = await auditFor(first);
    expect(audit.map((row) => row.action)).toEqual(['change_request.created', 'change_request.superseded']);
    expect(audit[1]!.details).toMatchObject({ replacedBy: second, targetType: 'silver_category', itemId: null });
    expect(await decideRequest(owner, first, 'approve')).toMatchObject({ ok: false, reason: 'superseded' });
  });

  it('keeps the two kinds apart, and leaves requests about existing items alone', async () => {
    const { draft, id } = await existingCategory(owner, { name: 'Plain Work' });
    const rename = await requestedChange(manager, { ...draft, id, expectedVersion: 1, name: 'Fancy' });
    const newCategory = await requestedChange(manager, category({ name: 'Fancy' }));
    const asTemplate = ok(await saveTemplate(manager, template({ name: 'fancy' })));
    if (asTemplate.status !== 'requested') throw new Error('not requested');
    expect(await requestRow(rename)).toMatchObject({ status: 'pending' });
    expect(await requestRow(newCategory)).toMatchObject({ status: 'pending' });
    ok(await saveTemplate(manager, template({ name: 'FANCY' })));
    expect(await requestRow(asTemplate.requestId)).toMatchObject({ status: 'superseded' });
    expect(await requestRow(newCategory)).toMatchObject({ status: 'pending' });
  });

  it('keeps exactly one waiting when several arrive at once', async () => {
    const results = await Promise.all(['Temple', 'TEMPLE', ' temple', 'tEmPlE'].map((name) => saveCategory(manager, category({ name }))));
    expect(results.every((result) => result.ok)).toBe(true);
    expect(await pendingRows()).toHaveLength(1);
  });
});

describe('the waiting list flags a name that is already taken', () => {
  it('flags new items and renames, for the same kind only, ignoring capital letters', async () => {
    const { draft, id } = await existingCategory(owner, { name: 'Machine' });
    await requestedChange(manager, category({ name: 'Antique' }));
    await requestedChange(manager, { ...draft, id, expectedVersion: 1, name: 'Casting' });
    ok(await saveTemplate(manager, template({ name: 'Machine' })));
    const flags = async () =>
      Object.fromEntries(ok(await listPendingRequests(owner)).requests.map((request) => [`${request.targetType} ${request.name}`, request.nameTaken]));
    expect(await flags()).toEqual({ 'silver_category Antique': false, 'silver_category Casting': false, 'charge_template Machine': false });
    await existingCategory(owner, { name: ' antique', active: false });
    await existingCategory(owner, { name: 'CASTING' });
    expect(await flags()).toEqual({ 'silver_category Antique': true, 'silver_category Casting': true, 'charge_template Machine': false });
  });

  it('does not flag an item’s own unchanged name', async () => {
    const { draft, id } = await existingCategory(owner);
    await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    expect(ok(await listPendingRequests(owner)).requests[0]).toMatchObject({ nameTaken: false });
  });
});

describe('refusals from the pricing calculation are in plain English', () => {
  it('says a price too large to work out plainly, with no internal words', async () => {
    const huge: ChargeLine[] = Array.from({ length: 20 }, (_, index) => ({
      id: `line-${index}`,
      name: `Charge ${index + 1}`,
      basis: 'percent',
      percentOf: 'running_total',
      value: 100_000,
      customerVisible: false,
    }));
    for (const result of [await saveCategory(owner, category({ lines: huge })), await saveTemplate(owner, template({ lines: huge }))]) {
      expect(result).toEqual({
        ok: false,
        reason: 'invalid_lines',
        message: 'Check the charges. Together they make a price too large to work out exactly. Make some charges smaller.',
      });
    }
  });
});

describe('who may do what', () => {
  it('lets a Catalog Editor view but not change, request or decide', async () => {
    const { draft, id } = await existingCategory(owner);
    const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    const before = await snapshot();
    const results = [
      await saveCategory(editor, category()),
      await saveCategory(editor, { ...draft, id, expectedVersion: 1, active: false }),
      await saveTemplate(editor, template()),
      await saveSettings(editor, settings()),
      await listPendingRequests(editor),
      await decideRequest(editor, requestId, 'approve'),
    ];
    for (const result of results) expect(result).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await snapshot()).toEqual(before);
    expect(ok(await listCategories(editor)).categories).toHaveLength(1);
    expect(ok(await listTemplates(editor)).templates).toHaveLength(0);
  });

  it('lets only the Owner approve, reject or change settings', async () => {
    const requestId = await requestedChange(manager, category());
    const before = await snapshot();
    for (const result of [
      await decideRequest(manager, requestId, 'approve'),
      await decideRequest(manager, requestId, 'reject'),
      await saveSettings(manager, settings()),
    ]) {
      expect(result).toMatchObject({ ok: false, reason: 'forbidden' });
    }
    expect(await snapshot()).toEqual(before);
  });

  it('refuses a deactivated person, one with a pending password change, and one whose role lost the permission', async () => {
    const { draft, id } = await existingCategory(owner);
    const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    const deactivated = await addPerson('owner');
    await db.update(users).set({ active: false }).where(eq(users.id, deactivated.id));
    const pendingPassword = await addPerson('owner', { mustChangePassword: true });
    const demotedToEditor = await addPerson('owner');
    await db.update(users).set({ role: 'catalog_editor' }).where(eq(users.id, demotedToEditor.id));
    const gone = { ...owner, id: '00000000-0000-4000-8000-000000000000' };
    const madeUp = { ...owner, role: 'toString' as never };
    const before = await snapshot();
    for (const viewer of [deactivated, pendingPassword, demotedToEditor, gone, { ...owner, id: 'x' }, madeUp]) {
      const results = [
        await saveCategory(viewer, { ...draft, id, expectedVersion: 1, finish: 'oxidised' }),
        await saveTemplate(viewer, template()),
        await saveSettings(viewer, settings()),
        await decideRequest(viewer, requestId, 'approve'),
        await listPendingRequests(viewer),
      ];
      for (const result of results) expect(result).toMatchObject({ ok: false, reason: 'forbidden' });
    }
    for (const viewer of [deactivated, pendingPassword, gone]) {
      expect(await listCategories(viewer)).toMatchObject({ ok: false, reason: 'forbidden' });
      expect(await listTemplates(viewer)).toMatchObject({ ok: false, reason: 'forbidden' });
    }
    expect(await snapshot()).toEqual(before);
  });

  it('treats an Owner who has been made a Manager as a Manager: a request, never a direct change', async () => {
    const { draft, id } = await existingCategory(owner);
    const demoted = await addPerson('owner');
    await db.update(users).set({ role: 'manager' }).where(eq(users.id, demoted.id));
    const result = ok(await saveCategory(demoted, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 }));
    expect(result.status).toBe('requested');
    expect(await categoryRow(id)).toMatchObject({ ratePaisePerGram: 10000, version: 1 });
    if (result.status !== 'requested') return;
    expect(await decideRequest(demoted, result.requestId, 'approve')).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await saveSettings(demoted, settings())).toMatchObject({ ok: false, reason: 'forbidden' });
  });

  it('waits for a role change in progress and then obeys it', async () => {
    const leaving = await addPerson('owner');
    const result = await whileHeld(
      (holder) => holder.update(users).set({ active: false }).where(eq(users.id, leaving.id)),
      () => saveCategory(leaving, category()),
    );
    expect(result).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await db.select().from(silverCategories)).toHaveLength(0);
  });
});

describe('templates', () => {
  it('the Owner creates, changes and deactivates at once, never deleting', async () => {
    const draft = template({ name: '  Festival  ' });
    const created = ok(await saveTemplate(owner, draft));
    if (created.status !== 'applied') throw new Error('not applied');
    expect(await templateRow(created.id)).toMatchObject({ name: 'Festival', lines: lines(), active: true, version: 1 });
    expect(ok(await saveTemplate(owner, { ...draft, id: created.id, expectedVersion: 1, active: false }))).toMatchObject({
      status: 'applied',
      version: 2,
    });
    expect(await templateRow(created.id)).toMatchObject({ active: false, version: 2 });
    expect(await saveTemplate(owner, { ...draft, id: created.id, expectedVersion: 1, lines: [] })).toMatchObject({ ok: false, reason: 'stale' });
    expect(await actionsFor(created.id)).toEqual(['template.saved', 'template.saved']);
    expect(ok(await listTemplates(editor)).templates).toEqual([{ id: created.id, name: 'Festival', lines: lines(), active: false, version: 2 }]);
    expect(await db.select().from(silverRateHistory)).toHaveLength(0);
  });

  it('a Manager asks; approve applies, a stale approval is refused', async () => {
    const draft = template();
    const asked = ok(await saveTemplate(manager, draft));
    if (asked.status !== 'requested') throw new Error('not requested');
    expect(await db.select().from(chargeTemplates)).toHaveLength(0);
    const approved = ok(await decideRequest(owner, asked.requestId, 'approve'));
    if (approved.status !== 'approved') throw new Error('not approved');
    const id = approved.targetId;
    expect(await templateRow(id)).toMatchObject({ ...draft, version: 1 });
    const edit = ok(await saveTemplate(manager, { ...draft, id, expectedVersion: 1, lines: [] }));
    if (edit.status !== 'requested') throw new Error('not requested');
    expect(await requestRow(edit.requestId)).toMatchObject({ targetType: 'charge_template', baseVersion: 1, before: draft, after: { ...draft, lines: [] } });
    ok(await saveTemplate(owner, { ...draft, id, expectedVersion: 1, active: false }));
    expect(await decideRequest(owner, edit.requestId, 'approve')).toMatchObject({ ok: false, reason: 'stale' });
    expect(await templateRow(id)).toMatchObject({ lines: lines(), active: false, version: 2 });
  });
});

describe('names are unique', () => {
  it('refuses a name that differs only by case or surrounding spaces, with a plain message', async () => {
    await existingCategory(owner, { name: 'Hand-made 92.5' });
    const second = await existingCategory(owner, { name: 'Machine' });
    const before = await snapshot();
    for (const viewer of [owner, manager]) {
      const created = await saveCategory(viewer, category({ name: '  HAND-MADE 92.5 ' }));
      expect(created).toMatchObject({ ok: false, reason: 'duplicate_name', message: expect.stringMatching(/name/i) as string });
      expect(await saveCategory(viewer, { ...second.draft, id: second.id, expectedVersion: 1, name: 'hand-made 92.5' })).toMatchObject({
        ok: false,
        reason: 'duplicate_name',
      });
    }
    expect(await snapshot()).toEqual(before);
    // Changing only the capital letters of its own name is allowed.
    ok(await saveCategory(owner, { ...second.draft, id: second.id, expectedVersion: 1, name: 'MACHINE' }));
  });

  it('includes deactivated items, and keeps categories and templates separate', async () => {
    await existingCategory(owner, { name: 'Old', active: false });
    expect(await saveCategory(owner, category({ name: 'old' }))).toMatchObject({ ok: false, reason: 'duplicate_name' });
    ok(await saveTemplate(owner, template({ name: 'Old' })));
    expect(await saveTemplate(owner, template({ name: ' oLd' }))).toMatchObject({ ok: false, reason: 'duplicate_name' });
  });

  it('refuses to approve a new item whose name was taken while it waited, leaving the request waiting', async () => {
    const requestId = await requestedChange(manager, category({ name: 'Antique' }));
    await existingCategory(owner, { name: ' antique ' });
    const before = await snapshot();
    expect(await decideRequest(owner, requestId, 'approve')).toMatchObject({ ok: false, reason: 'duplicate_name' });
    expect(await snapshot()).toEqual(before);
    expect(await requestRow(requestId)).toMatchObject({ status: 'pending' });
    ok(await decideRequest(owner, requestId, 'reject'));
  });

  it('stays unique when many are created at the same moment', async () => {
    for (let round = 0; round < 3; round += 1) {
      const names = ['Temple', 'TEMPLE', ' temple', 'Temple ', 'tEmPlE', 'temple'].map((name) => `${name.trimEnd()} ${round}`);
      const results = await Promise.all(names.map((name) => saveCategory(owner, category({ name }))));
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      for (const result of results.filter((r) => !r.ok)) expect(result).toMatchObject({ reason: 'duplicate_name' });
      const templates = await Promise.all(names.map((name) => saveTemplate(owner, template({ name }))));
      expect(templates.filter((result) => result.ok)).toHaveLength(1);
    }
    expect(await db.select().from(silverCategories)).toHaveLength(3);
    expect(await db.select().from(chargeTemplates)).toHaveLength(3);
  });

  it('stays unique when two new-item requests are approved at the same moment', async () => {
    for (let round = 0; round < 4; round += 1) {
      const first = await requestedChange(manager, category({ name: `Bridal ${round}` }));
      // The services keep one waiting request per new name, so the second is written directly.
      const second = category({ name: `BRIDAL ${round}` });
      const [direct] = await db
        .insert(changeRequests)
        .values({ targetType: 'silver_category', targetId: null, baseVersion: 0, before: null, after: { ...second }, requestedBy: manager.id })
        .returning({ id: changeRequests.id });
      const ids = [first, direct!.id];
      const results = await Promise.all(ids.map((id) => decideRequest(owner, id, 'approve')));
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.find((result) => !result.ok)).toMatchObject({ reason: 'duplicate_name' });
    }
    expect(await db.select().from(silverCategories)).toHaveLength(4);
  });

  it('gives the same refusal when the database itself finds the name taken', async () => {
    const result = await whileHeld(
      (holder) => holder.insert(silverCategories).values({ ...category({ name: 'Held' }) }),
      () => saveCategory(owner, category({ name: 'Held' })),
    );
    expect(result).toMatchObject({ ok: false, reason: 'duplicate_name' });
    expect(await db.select().from(silverCategories)).toHaveLength(1);
  });
});

describe('things happening at the same moment', () => {
  it('applies a request once when approved twice at once', async () => {
    const second = await addPerson('owner');
    const { draft, id } = await existingCategory(owner);
    for (let round = 1; round <= 5; round += 1) {
      const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: round, ratePaisePerGram: 10000 + round });
      const results = await Promise.all([decideRequest(owner, requestId, 'approve'), decideRequest(second, requestId, 'approve')]);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.find((result) => !result.ok)).toMatchObject({ reason: 'already_decided' });
      expect(await categoryRow(id)).toMatchObject({ version: round + 1, ratePaisePerGram: 10000 + round });
      expect(await historyOf(id)).toHaveLength(round + 1);
      expect((await actionsFor(requestId)).filter((action) => action === 'change_request.approved')).toHaveLength(1);
    }
  });

  it('creates a new item once when its request is approved twice at once', async () => {
    const requestId = await requestedChange(manager, category());
    const results = await Promise.all([decideRequest(owner, requestId, 'approve'), decideRequest(owner, requestId, 'approve')]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await db.select().from(silverCategories)).toHaveLength(1);
  });

  it('lets only one of approve and reject win', async () => {
    const { draft, id } = await existingCategory(owner);
    let version = 1;
    for (let round = 1; round <= 6; round += 1) {
      const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: version, ratePaisePerGram: 10000 + round });
      const decisions = round % 2 ? (['approve', 'reject'] as const) : (['reject', 'approve'] as const);
      const results = await Promise.all(decisions.map((decision) => decideRequest(owner, requestId, decision)));
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      const approved = (await requestRow(requestId)).status === 'approved';
      if (approved) version += 1;
      expect(await categoryRow(id)).toMatchObject({ version });
      expect(await historyOf(id)).toHaveLength(version);
    }
  });

  it('never overwrites an Owner change that races an approval', async () => {
    const { draft, id } = await existingCategory(owner);
    let version = 1;
    for (let round = 1; round <= 6; round += 1) {
      const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: version, ratePaisePerGram: 20000 + round });
      const [approval, direct] = await Promise.all([
        decideRequest(owner, requestId, 'approve'),
        saveCategory(owner, { ...draft, id, expectedVersion: version, ratePaisePerGram: 30000 + round }),
      ]);
      expect([approval, direct].filter((result) => result.ok)).toHaveLength(1);
      expect([approval, direct].find((result) => !result.ok)).toMatchObject({ reason: 'stale' });
      version += 1;
      expect(await categoryRow(id)).toMatchObject({ version, ratePaisePerGram: (approval.ok ? 20000 : 30000) + round });
    }
  });

  it('applies only one of several direct changes made from the same version', async () => {
    const { draft, id } = await existingCategory(owner);
    const results = await Promise.all(
      [1, 2, 3, 4, 5, 6].map((n) => saveCategory(owner, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 10000 + n })),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    for (const result of results.filter((r) => !r.ok)) expect(result).toMatchObject({ reason: 'stale' });
    expect(await categoryRow(id)).toMatchObject({ version: 2 });
    expect(await historyOf(id)).toHaveLength(2);
  });

  it('keeps exactly one request pending when several arrive at once', async () => {
    const { draft, id } = await existingCategory(owner);
    const results = await Promise.all(
      [1, 2, 3, 4, 5, 6].map((n) => saveCategory(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 10000 + n })),
    );
    for (const result of results) expect(result).toMatchObject({ ok: true, status: 'requested' });
    const rows = await db.select().from(changeRequests);
    expect(rows.map((row) => row.status).sort()).toEqual(['pending', ...Array<string>(5).fill('superseded')]);
  });

  it('refuses a change when the item moved on while it was being saved (the version is part of the update)', async () => {
    const { draft, id } = await existingCategory(owner);
    const result = await whileHeld(
      (holder) => holder.update(silverCategories).set({ ratePaisePerGram: 15000, version: 2 }).where(eq(silverCategories.id, id)),
      () => saveCategory(owner, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 }),
    );
    expect(result).toMatchObject({ ok: false, reason: 'stale' });
    expect(await categoryRow(id)).toMatchObject({ ratePaisePerGram: 15000, version: 2 });
    expect(await historyOf(id)).toHaveLength(1);
  });

  it('refuses an approval when the item moved on while it was being applied, leaving the request waiting', async () => {
    const { draft, id } = await existingCategory(owner);
    const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    const result = await whileHeld(
      (holder) => holder.update(silverCategories).set({ ratePaisePerGram: 15000, version: 2 }).where(eq(silverCategories.id, id)),
      () => decideRequest(owner, requestId, 'approve'),
    );
    expect(result).toMatchObject({ ok: false, reason: 'stale' });
    expect(await categoryRow(id)).toMatchObject({ ratePaisePerGram: 15000, version: 2 });
    expect(await requestRow(requestId)).toMatchObject({ status: 'pending', decidedBy: null });
    expect(await actionsFor(requestId)).toEqual(['change_request.created']);
  });

  it('replaces a request that appeared at the same moment (the one-pending-request conflict)', async () => {
    const { draft, id } = await existingCategory(owner);
    let heldId = '';
    const result = await whileHeld(
      async (holder) => {
        const [row] = await holder
          .insert(changeRequests)
          .values({ targetType: 'silver_category', targetId: id, baseVersion: 1, before: { ...draft }, after: { ...draft }, requestedBy: manager.id })
          .returning({ id: changeRequests.id });
        heldId = row!.id;
      },
      () => saveCategory(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 }),
    );
    expect(result).toMatchObject({ ok: true, status: 'requested' });
    expect(await requestRow(heldId)).toMatchObject({ status: 'superseded' });
    expect(await pendingRows()).toHaveLength(1);
  });
});

describe('what a category or template may contain', () => {
  const line = (over: Record<string, unknown> = {}) => ({ id: 'a', name: 'Charge', basis: 'fixed', value: 100, customerVisible: false, ...over });
  const cases: [string, Record<string, unknown>, string][] = [
    ['blank name', { name: '   ' }, 'invalid_name'],
    ['name with no letter or number', { name: '​​' }, 'invalid_name'],
    ['name too long', { name: 'x'.repeat(81) }, 'invalid_name'],
    ['name with a control character', { name: 'a\u0000b' }, 'invalid_name'],
    ['name with half a character', { name: 'a\ud800' }, 'invalid_name'],
    ['name not text', { name: 5 }, 'invalid_name'],
    ['rate zero', { ratePaisePerGram: 0 }, 'invalid_rate'],
    ['rate negative', { ratePaisePerGram: -1 }, 'invalid_rate'],
    ['rate with a fraction', { ratePaisePerGram: 100.5 }, 'invalid_rate'],
    ['rate too large for the database', { ratePaisePerGram: 2_147_483_648 }, 'invalid_rate'],
    ['rate as text', { ratePaisePerGram: '10000' }, 'invalid_rate'],
    ['rate not a number', { ratePaisePerGram: Number.NaN }, 'invalid_rate'],
    ['unknown purity', { purity: '99.9' }, 'invalid_purity'],
    ['verified not yes or no', { purityVerified: 'yes' }, 'invalid_purity'],
    ['unknown finish', { finish: 'gold' }, 'invalid_finish'],
    ['active missing', { active: undefined }, 'invalid_status'],
    ['active as text', { active: 'false' }, 'invalid_status'],
    ['lines missing', { lines: undefined }, 'invalid_lines'],
    ['too many lines', { lines: Array.from({ length: 21 }, (_, i) => line({ id: `l${i}` })) }, 'invalid_lines'],
    ['two lines with one id', { lines: [line(), line({ name: 'Other' })] }, 'invalid_lines'],
    ['line id blank', { lines: [line({ id: ' ' })] }, 'invalid_lines'],
    ['line id with odd characters', { lines: [line({ id: 'a\u0000' })] }, 'invalid_lines'],
    ['line name blank', { lines: [line({ name: ' ' })] }, 'invalid_lines'],
    ['line name too long', { lines: [line({ name: 'x'.repeat(61) })] }, 'invalid_lines'],
    ['unknown basis', { lines: [line({ basis: 'per_stone' })] }, 'invalid_lines'],
    ['negative value', { lines: [line({ value: -1 })] }, 'invalid_lines'],
    ['value with a fraction', { lines: [line({ value: 1.5 })] }, 'invalid_lines'],
    ['amount too large', { lines: [line({ value: 2_147_483_648 })] }, 'invalid_lines'],
    ['percent above 1000', { lines: [line({ basis: 'percent', percentOf: 'silver_value', value: 100_001 })] }, 'invalid_lines'],
    ['percent of nothing', { lines: [line({ basis: 'percent' })] }, 'invalid_lines'],
    ['visibility missing', { lines: [line({ customerVisible: undefined })] }, 'invalid_lines'],
    [
      'charges that cannot be worked out exactly',
      { lines: Array.from({ length: 20 }, (_, i) => line({ id: `p${i}`, basis: 'percent', percentOf: 'running_total', value: 100_000 })) },
      'invalid_lines',
    ],
  ];

  it.each(cases)('refuses %s, with a plain message and nothing written', async (_label, over, reason) => {
    const before = await snapshot();
    for (const viewer of [owner, manager]) {
      const result = await saveCategory(viewer, { ...category(), ...over });
      expect(result).toMatchObject({ ok: false, reason });
      if (result.ok) return;
      expect(result.message.length).toBeGreaterThan(5);
      expect(result.message).not.toMatch(/zod|expected|invalid|undefined|null|_|basis point|paise|json/i);
    }
    expect(await snapshot()).toEqual(before);
  });

  it('checks templates the same way', async () => {
    for (const [over, reason] of [
      [{ name: '' }, 'invalid_name'],
      [{ lines: [line(), line()] }, 'invalid_lines'],
      [{ active: 1 }, 'invalid_status'],
    ] as const) {
      expect(await saveTemplate(owner, { ...template(), ...over } as never)).toMatchObject({ ok: false, reason });
    }
    for (const draft of [null, undefined, 'text', 7]) {
      expect(await saveTemplate(owner, draft as never)).toMatchObject({ ok: false, reason: 'invalid_details' });
      expect(await saveCategory(owner, draft as never)).toMatchObject({ ok: false, reason: 'invalid_details' });
    }
    expect(await db.select().from(chargeTemplates)).toHaveLength(0);
  });

  it('accepts the limits, and stores only the known values', async () => {
    const result = ok(
      await saveCategory(owner, {
        ...category({ name: 'x'.repeat(80), ratePaisePerGram: 2_147_483_647 }),
        lines: [
          line({ name: 'y'.repeat(60), value: 2_147_483_647, extra: 'dropped', percentOf: 'silver_value' }),
          line({ id: 'b', basis: 'percent', percentOf: 'running_total', value: 100_000 }),
          line({ id: 'c', value: 0 }),
        ],
        role: 'owner',
      } as never),
    );
    if (result.status !== 'applied') throw new Error('not applied');
    expect((await categoryRow(result.id)).lines).toEqual([
      { id: 'a', name: 'y'.repeat(60), basis: 'fixed', value: 2_147_483_647, customerVisible: false },
      { id: 'b', name: 'Charge', basis: 'percent', value: 100_000, percentOf: 'running_total', customerVisible: false },
      { id: 'c', name: 'Charge', basis: 'fixed', value: 0, customerVisible: false },
    ]);
    ok(await saveCategory(owner, category({ ratePaisePerGram: 1, lines: [] })));
  });
});

describe('pricing settings', () => {
  it('saves for the first time, then changes, with the version and an audit entry', async () => {
    const earlier = (await auditFor('1')).length;
    expect(await saveSettings(owner, settings())).toEqual({ ok: true, version: 1 });
    expect(await getPricingSettings()).toEqual({
      rounding: { stepPaise: 1000, mode: 'up' },
      gst: { enabled: false, rateBasisPoints: 300 },
      gstNumber: null,
      version: 1,
    });
    expect(
      await saveSettings(owner, settings({ expectedVersion: 1, gst: { enabled: true, rateBasisPoints: 500 }, gstNumber: '  29ABCDE1234F1Z5 ' })),
    ).toEqual({ ok: true, version: 2 });
    expect(await getPricingSettings()).toMatchObject({ gst: { enabled: true, rateBasisPoints: 500 }, gstNumber: '29ABCDE1234F1Z5', version: 2 });
    expect(await db.select().from(pricingSettings)).toHaveLength(1);
    const audit = (await auditFor('1')).slice(earlier);
    expect(audit).toHaveLength(2);
    expect(audit[1]).toMatchObject({ userId: owner.id, action: 'settings.saved', entityType: 'pricing_settings' });
    const details = audit[1]!.details as { from: string; to: string; version: number };
    expect(details.version).toBe(2);
    expect(JSON.parse(details.from)).toMatchObject({ gstEnabled: false, gstNumber: null });
    expect(JSON.parse(details.to)).toMatchObject({ gstEnabled: true, gstNumber: '29ABCDE1234F1Z5' });
  });

  it('requires a GST number to switch GST on; blank counts as none', async () => {
    for (const gstNumber of [null, '', '   ']) {
      const result = await saveSettings(owner, settings({ gst: { enabled: true, rateBasisPoints: 300 }, gstNumber }));
      expect(result).toMatchObject({ ok: false, reason: 'gst_number_required', message: expect.stringContaining('GST number') as string });
    }
    expect(await db.select().from(pricingSettings)).toHaveLength(0);
    ok(await saveSettings(owner, settings({ gstNumber: '   ' })));
    expect(await getPricingSettings()).toMatchObject({ gstNumber: null });
  });

  it('refuses values outside the allowed choices', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ rounding: { stepPaise: 500, mode: 'up' } }, 'invalid_rounding'],
      [{ rounding: { stepPaise: '100', mode: 'up' } }, 'invalid_rounding'],
      [{ rounding: { stepPaise: 100, mode: 'down' } }, 'invalid_rounding'],
      [{ rounding: undefined }, 'invalid_rounding'],
      [{ gst: { enabled: 'true', rateBasisPoints: 300 } }, 'invalid_gst'],
      [{ gst: undefined }, 'invalid_gst'],
      [{ gst: { enabled: false, rateBasisPoints: -1 } }, 'invalid_gst_rate'],
      [{ gst: { enabled: false, rateBasisPoints: 4001 } }, 'invalid_gst_rate'],
      [{ gst: { enabled: false, rateBasisPoints: 2.5 } }, 'invalid_gst_rate'],
      [{ gstNumber: 'x'.repeat(21) }, 'invalid_gst_number'],
      [{ gstNumber: 'a\u0000' }, 'invalid_gst_number'],
      [{ gstNumber: undefined }, 'invalid_gst_number'],
      [{ gstNumber: 12 }, 'invalid_gst_number'],
      [{ expectedVersion: undefined }, 'invalid_details'],
      [{ expectedVersion: -1 }, 'invalid_details'],
      [{ expectedVersion: 3 }, 'stale'],
    ];
    for (const [over, reason] of cases) {
      expect(await saveSettings(owner, { ...settings(), ...over }), JSON.stringify(over)).toMatchObject({ ok: false, reason });
    }
    expect(await saveSettings(owner, null as never)).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await db.select().from(pricingSettings)).toHaveLength(0);
    ok(await saveSettings(owner, settings({ gst: { enabled: true, rateBasisPoints: 4000 }, gstNumber: 'G' })));
  });

  it('refuses an out-of-date change and a change of nothing', async () => {
    ok(await saveSettings(owner, settings()));
    const before = await snapshot();
    expect(await saveSettings(owner, settings({ rounding: { stepPaise: 5000, mode: 'up' } }))).toMatchObject({ ok: false, reason: 'stale' });
    expect(await saveSettings(owner, settings({ expectedVersion: 1 }))).toMatchObject({ ok: false, reason: 'nothing_changed' });
    expect(await snapshot()).toEqual(before);
  });

  it('saves once when the first save arrives several times at once', async () => {
    for (let round = 0; round < 4; round += 1) {
      await db.delete(pricingSettings);
      const results = await Promise.all(
        ([100, 1000, 5000, 100, 1000] as const).map((stepPaise) => saveSettings(owner, settings({ rounding: { stepPaise, mode: 'up' } }))),
      );
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      for (const result of results.filter((r) => !r.ok)) expect(result).toMatchObject({ reason: 'stale' });
      expect(await db.select().from(pricingSettings)).toHaveLength(1);
    }
  });

  it('refuses the first save when a row appears while it is being saved', async () => {
    const result = await whileHeld(
      (holder) => holder.insert(pricingSettings).values({ roundingStepPaise: 5000 }),
      () => saveSettings(owner, settings()),
    );
    expect(result).toMatchObject({ ok: false, reason: 'stale' });
    expect(await getPricingSettings()).toMatchObject({ rounding: { stepPaise: 5000 }, version: 1 });
  });

  it('refuses a change when the settings moved on while it was being saved', async () => {
    ok(await saveSettings(owner, settings()));
    const result = await whileHeld(
      (holder) => holder.update(pricingSettings).set({ roundingStepPaise: 5000, version: 2 }),
      () => saveSettings(owner, settings({ expectedVersion: 1, rounding: { stepPaise: 100, mode: 'up' } })),
    );
    expect(result).toMatchObject({ ok: false, reason: 'stale' });
    expect(await getPricingSettings()).toMatchObject({ rounding: { stepPaise: 5000 }, version: 2 });
  });
});

describe('when the audit entry cannot be written', () => {
  const failing = (action: string) => db.execute(sql`insert into test_pricing_audit_failures (action) values (${action})`);

  it.each([
    'category.saved',
    'template.saved',
    'settings.saved',
    'change_request.created',
    'change_request.superseded',
    'change_request.approved',
    'change_request.rejected',
  ])('changes nothing and answers in plain words (%s)', async (action) => {
    const { draft, id } = await existingCategory(owner);
    const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    await failing(action);
    const before = await snapshot();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const attempts: Record<string, () => Promise<Result>> = {
      'category.saved': () => decideRequest(owner, requestId, 'approve'),
      'template.saved': () => saveTemplate(owner, template()),
      'settings.saved': () => saveSettings(owner, settings()),
      'change_request.created': () => saveCategory(manager, category()),
      'change_request.superseded': () => saveCategory(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 13000 }),
      'change_request.approved': () => decideRequest(owner, requestId, 'approve'),
      'change_request.rejected': () => decideRequest(owner, requestId, 'reject'),
    };
    const result = await attempts[action]!();
    const logged = JSON.stringify(log.mock.calls);
    log.mockRestore();
    expect(result).toEqual({ ok: false, reason: 'unavailable', message: 'Something went wrong and nothing was saved. Please try again.' });
    expect(logged).not.toContain('audit write refused');
    expect(await snapshot()).toEqual(before);
  });
});

describe('price requests whose size or piece is gone', () => {
  it.each(['size_price', 'piece_price'] as const)('leaves a %s request out of the list and refuses to approve it', async (targetType) => {
    const [request] = await db
      .insert(changeRequests)
      .values({ targetType, targetId: crypto.randomUUID(), baseVersion: 1, after: { name: 'Toe ring' }, requestedBy: manager.id })
      .returning();
    expect(ok(await listPendingRequests(owner)).requests).toEqual([]);
    const before = await snapshot();
    expect(await decideRequest(owner, request!.id, 'approve')).toMatchObject({ ok: false, reason: 'not_found' });
    expect(await snapshot()).toEqual(before);
    await db.delete(changeRequests).where(eq(changeRequests.id, request!.id));
  });
});

describe('every pricing audit entry', () => {
  it('names an actor and holds only plain values', async () => {
    const { draft, id } = await existingCategory(owner);
    const requestId = await requestedChange(manager, { ...draft, id, expectedVersion: 1, ratePaisePerGram: 12000 });
    ok(await decideRequest(owner, requestId, 'approve'));
    const rows = await db.select().from(auditLogs).where(and(inArray(auditLogs.entityId, [id, requestId])));
    expect(rows.map((row) => row.action).sort()).toEqual(
      ['category.saved', 'category.saved', 'change_request.approved', 'change_request.created'].sort(),
    );
    for (const row of rows) {
      expect(row.userId).not.toBeNull();
      for (const value of Object.values(row.details as Record<string, unknown>)) {
        expect(value === null || ['string', 'number', 'boolean'].includes(typeof value)).toBe(true);
      }
    }
  });
});
