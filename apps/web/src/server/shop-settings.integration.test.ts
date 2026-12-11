// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
import { auditLogs, closeDb, getDb, shopSettings, users, type UserRole } from '@argiva/db';
import { asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { describeEntry } from '../components/admin/history/describe';
import type { Viewer } from './auth/guard';
import { listHistory } from './admin/history';
import { getShopSettings, getWhatsapp, saveWhatsapp, type WhatsappInput } from './shop-settings';

const db = getDb();

let counter = 0;
async function addPerson(role: UserRole): Promise<Viewer> {
  const [user] = await db
    .insert(users)
    .values({ email: `shop-settings-${role}-${++counter}@example.test`, name: `Shop ${role}`, role })
    .returning();
  return { id: user!.id, name: user!.name, email: user!.email, role: role as Viewer['role'] };
}

const input = (over: Partial<WhatsappInput> = {}): WhatsappInput => ({ enabled: true, number: '98765 43210', expectedVersion: 0, ...over });
const auditRows = () => db.select().from(auditLogs).where(eq(auditLogs.entityType, 'shop_settings')).orderBy(asc(auditLogs.createdAt));

let owner: Viewer;
let manager: Viewer;
let editor: Viewer;
let rowsAtStart: number;

beforeAll(async () => {
  rowsAtStart = (await db.select().from(shopSettings)).length;
  owner = await addPerson('owner');
  manager = await addPerson('manager');
  editor = await addPerson('catalog_editor');
});

beforeEach(async () => {
  await db.delete(shopSettings);
});

afterAll(async () => {
  await closeDb();
});

describe('Ask on WhatsApp', () => {
  it('starts with no row, and the link off', async () => {
    expect(rowsAtStart).toBe(0);
    expect(await getWhatsapp()).toBeNull();
    expect(await getShopSettings()).toEqual({ whatsappEnabled: false, whatsappNumber: null, version: 0 });
    expect(await db.select().from(shopSettings)).toHaveLength(0);
  });

  it('lets the Owner save, then change, with the version going up', async () => {
    expect(await saveWhatsapp(owner, input())).toEqual({ ok: true, version: 1 });
    expect(await getWhatsapp()).toEqual({ number: '919876543210' });
    expect(await saveWhatsapp(owner, input({ expectedVersion: 1, number: '+44 20 7946 0958' }))).toEqual({ ok: true, version: 2 });
    expect(await getWhatsapp()).toEqual({ number: '442079460958' });
    expect(await db.select().from(shopSettings)).toHaveLength(1);
  });

  it.each([
    ['Manager', () => manager],
    ['Catalog Editor', () => editor],
  ])('refuses a %s and writes nothing', async (_name, who) => {
    expect(await saveWhatsapp(who(), input())).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await db.select().from(shopSettings)).toHaveLength(0);
  });

  it('refuses Yes without a number, in plain words', async () => {
    for (const number of ['', '   ']) {
      expect(await saveWhatsapp(owner, input({ number }))).toEqual({
        ok: false,
        reason: 'whatsapp_number_required',
        message: 'Enter the WhatsApp number first.',
      });
    }
    expect(await db.select().from(shopSettings)).toHaveLength(0);
  });

  it('refuses a number that cannot be read, with Yes or No', async () => {
    for (const enabled of [true, false]) {
      expect(await saveWhatsapp(owner, input({ enabled, number: '12345' }))).toEqual({
        ok: false,
        reason: 'invalid_whatsapp_number',
        message: "That doesn't look like a phone number. Include all 10 digits.",
      });
    }
    expect(await db.select().from(shopSettings)).toHaveLength(0);
  });

  it('saves No with no number', async () => {
    expect(await saveWhatsapp(owner, input({ enabled: false, number: '' }))).toEqual({ ok: true, version: 1 });
    expect(await getShopSettings()).toEqual({ whatsappEnabled: false, whatsappNumber: null, version: 1 });
  });

  it('keeps the number when turned off, and shows nothing', async () => {
    await saveWhatsapp(owner, input());
    expect(await saveWhatsapp(owner, input({ enabled: false, expectedVersion: 1, number: '919876543210' }))).toEqual({ ok: true, version: 2 });
    expect(await getWhatsapp()).toBeNull();
    expect(await getShopSettings()).toEqual({ whatsappEnabled: false, whatsappNumber: '919876543210', version: 2 });
  });

  it('refuses an out-of-date version, and a save that changes nothing', async () => {
    await saveWhatsapp(owner, input());
    expect(await saveWhatsapp(owner, input({ expectedVersion: 0, number: '9123456789' }))).toMatchObject({ ok: false, reason: 'stale' });
    expect(await saveWhatsapp(owner, input({ expectedVersion: 1 }))).toMatchObject({ ok: false, reason: 'nothing_changed' });
    expect(await getShopSettings()).toMatchObject({ whatsappNumber: '919876543210', version: 1 });
  });

  it('refuses when the Owner was demoted, even if the viewer still says Owner', async () => {
    const [temp] = await db
      .insert(users)
      .values({ email: `shop-settings-demoted-${++counter}@example.test`, name: 'Demoted', role: 'manager' })
      .returning();
    const claimsOwner: Viewer = { id: temp!.id, name: temp!.name, email: temp!.email, role: 'owner' };
    expect(await saveWhatsapp(claimsOwner, input())).toMatchObject({ ok: false, reason: 'forbidden' });
  });

  it('appears in the History as the WhatsApp setting, and holds only plain values', async () => {
    const before = (await auditRows()).length;
    await saveWhatsapp(owner, input());
    const rows = (await auditRows()).slice(before);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: owner.id, action: 'whatsapp.saved', entityId: '1' });
    for (const value of Object.values(rows[0]!.details as Record<string, unknown>)) {
      expect(value === null || ['string', 'number', 'boolean'].includes(typeof value)).toBe(true);
    }
    const page = await listHistory(owner, {}, { db });
    if (!page.ok) throw new Error('refused');
    const entry = page.entries.find((one) => one.action === 'whatsapp.saved')!;
    const { sentence, changes } = describeEntry(entry);
    expect(sentence).toBe('Shop owner changed the WhatsApp setting.');
    expect(changes).toContainEqual({ label: 'Shown in the shop', from: null, to: 'Yes' });
    expect(changes).toContainEqual({ label: 'WhatsApp number', from: null, to: '919876543210' });
  });

  it('changes nothing when the audit entry cannot be written', async () => {
    await db.execute(sql`create table if not exists test_shop_audit_failures (action text primary key)`);
    await db.execute(sql`
      create or replace function test_refuse_shop_audit() returns trigger language plpgsql as $$
      begin
        if exists (select 1 from test_shop_audit_failures where action = new.action) then
          raise exception 'audit write refused by the test';
        end if;
        return new;
      end $$`);
    await db.execute(sql`drop trigger if exists test_refuse_shop_audit on audit_logs`);
    await db.execute(sql`create trigger test_refuse_shop_audit before insert on audit_logs for each row execute function test_refuse_shop_audit()`);
    await db.execute(sql`insert into test_shop_audit_failures (action) values ('whatsapp.saved')`);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(await saveWhatsapp(owner, input())).toMatchObject({ ok: false, reason: 'unavailable' });
      expect(await db.select().from(shopSettings)).toHaveLength(0);
    } finally {
      log.mockRestore();
      await db.execute(sql`drop trigger if exists test_refuse_shop_audit on audit_logs`);
    }
  });

  it('is refused by the database itself when on without a number', async () => {
    await expect(db.insert(shopSettings).values({ whatsappEnabled: true, whatsappNumber: null })).rejects.toThrow();
  });
});

describe('reading for the shop', () => {
  it('still answers, without the link, when the database cannot be read, and says so in the log', async () => {
    const broken = { db: { select: () => { throw new Error('connection refused to db.example.invalid'); } } } as never;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { readWhatsapp } = await import('./shop-settings');
      expect(await readWhatsapp({ db: broken })).toBeNull();
      expect(log).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(log.mock.calls)).not.toContain('example.invalid');
    } finally {
      log.mockRestore();
    }
  });
});
