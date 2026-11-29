import { readdirSync, readFileSync } from 'node:fs';
import { getTableColumns, is, SQL } from 'drizzle-orm';
import { getTableConfig, PgDialect, type PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import {
  accounts,
  auditLogs,
  categories,
  changeRequests,
  chargeTemplates,
  pricingSettings,
  rateLimits,
  sessions,
  silverCategories,
  silverRateHistory,
  twoFactors,
  verifications,
  orderItems,
  orders,
  products,
  productVariants,
  silverRates,
  stockReservations,
  users,
} from './schema';
import { getDb } from './index';

describe('Database Schema & Client', () => {
  it('exports all required domain tables', () => {
    expect(users).toBeDefined();
    expect(categories).toBeDefined();
    expect(products).toBeDefined();
    expect(productVariants).toBeDefined();
    expect(silverRates).toBeDefined();
    expect(orders).toBeDefined();
    expect(orderItems).toBeDefined();
    expect(stockReservations).toBeDefined();
    expect(auditLogs).toBeDefined();
  });

  it('defines the correct columns on users', () => {
    expect(users.id).toBeDefined();
    expect(users.email).toBeDefined();
    expect(users.name).toBeDefined();
    expect(users.role).toBeDefined();
    expect(users.createdAt).toBeDefined();
    expect(users.updatedAt).toBeDefined();
  });

  it('defines the correct columns on productVariants for ADR 0006 & ADR 0007', () => {
    expect(productVariants.id).toBeDefined();
    expect(productVariants.productId).toBeDefined();
    expect(productVariants.sku).toBeDefined();
    expect(productVariants.purity).toBeDefined();
    expect(productVariants.purityVerified).toBeDefined();
    expect(productVariants.finish).toBeDefined();
    expect(productVariants.weightGrams).toBeDefined();
    expect(productVariants.pricingMode).toBeDefined();
    expect(productVariants.fixedPricePaise).toBeDefined();
    expect(productVariants.makingChargesPaise).toBeDefined();
    expect(productVariants.isPair).toBeDefined();
  });

  it('defines pricingSnapshot on orderItems to preserve ADR 0007 snapshot invariants', () => {
    expect(orderItems.id).toBeDefined();
    expect(orderItems.orderId).toBeDefined();
    expect(orderItems.unitPricePaise).toBeDefined();
    expect(orderItems.pricingSnapshot).toBeDefined();
  });

  it('exports getDb function', () => {
    expect(typeof getDb).toBe('function');
  });
});

/**
 * One line per column, keyed by property name (the name Better Auth and our code use):
 * database name, SQL type, then `not null`, `pk`, `unique` and any literal or SQL default.
 */
function describeColumns(table: PgTable): Record<string, string> {
  return Object.fromEntries(
    Object.entries(getTableColumns(table)).map(([key, column]) => {
      const parts = [column.name, column.getSQLType()];
      if (column.primary) parts.push('pk');
      else if (column.notNull) parts.push('not null');
      if (column.isUnique) parts.push('unique');
      if (column.hasDefault) {
        const value = is(column.default, SQL)
          ? new PgDialect().sqlToQuery(column.default).sql
          : JSON.stringify(column.default);
        parts.push(`default ${value}`);
      }
      return [key, parts.join(' ')];
    }),
  );
}

function foreignKeys(table: PgTable): string[] {
  return getTableConfig(table).foreignKeys.map((key) => {
    const { columns, foreignTable, foreignColumns } = key.reference();
    return `${columns[0]!.name} -> ${getTableConfig(foreignTable).name}.${foreignColumns[0]!.name} ${key.onDelete}`;
  });
}

function indexedColumns(table: PgTable): string[] {
  return getTableConfig(table).indexes.map((index) =>
    index.config.columns.map((column) => (column as { name: string }).name).join(','),
  );
}

/** `name (columns)` for each unique index, with its condition when it is partial. */
function uniqueIndexes(table: PgTable): string[] {
  return getTableConfig(table)
    .indexes.filter((index) => index.config.unique)
    .map((index) => {
      const columns = index.config.columns.map((column) => (column as { name: string }).name).join(',');
      const where = index.config.where ? ` where ${new PgDialect().sqlToQuery(index.config.where).sql}` : '';
      return `${index.config.name} (${columns})${where}`;
    });
}

const id = 'id uuid pk default gen_random_uuid()';
const timestamptz = 'timestamp with time zone';
const createdAt = `created_at ${timestamptz} not null default now()`;
const updatedAt = `updated_at ${timestamptz} not null default now()`;

describe('Sign-in tables (Better Auth 1.7)', () => {
  it('adds only defaulted or nullable columns to users', () => {
    expect(describeColumns(users)).toMatchObject({
      emailVerified: 'email_verified boolean not null default false',
      image: 'image text',
      active: 'active boolean not null default true',
      mustChangePassword: 'must_change_password boolean not null default false',
      twoFactorEnabled: 'two_factor_enabled boolean default false',
      failedSignInCount: 'failed_sign_in_count integer not null default 0',
      signInLockedUntil: `sign_in_locked_until ${timestamptz}`,
      guideDismissedAt: `guide_dismissed_at ${timestamptz}`,
    });
  });

  it('defines sessions with the code-verified time (expires_at is the idle deadline)', () => {
    expect(getTableConfig(sessions).name).toBe('sessions');
    expect(describeColumns(sessions)).toEqual({
      id,
      expiresAt: `expires_at ${timestamptz} not null`,
      token: 'token text not null unique',
      createdAt,
      updatedAt,
      ipAddress: 'ip_address text',
      userAgent: 'user_agent text',
      userId: 'user_id uuid not null',
      mfaVerifiedAt: `mfa_verified_at ${timestamptz}`,
    });
    expect(foreignKeys(sessions)).toEqual(['user_id -> users.id cascade']);
    expect(indexedColumns(sessions)).toEqual(['user_id']);
  });

  it('defines accounts', () => {
    expect(getTableConfig(accounts).name).toBe('accounts');
    expect(describeColumns(accounts)).toEqual({
      id,
      accountId: 'account_id text not null',
      providerId: 'provider_id text not null',
      userId: 'user_id uuid not null',
      accessToken: 'access_token text',
      refreshToken: 'refresh_token text',
      idToken: 'id_token text',
      accessTokenExpiresAt: `access_token_expires_at ${timestamptz}`,
      refreshTokenExpiresAt: `refresh_token_expires_at ${timestamptz}`,
      scope: 'scope text',
      password: 'password text',
      createdAt,
      updatedAt,
    });
    expect(foreignKeys(accounts)).toEqual(['user_id -> users.id cascade']);
    expect(indexedColumns(accounts)).toEqual(['user_id', 'provider_id,account_id']);
  });

  it('allows each provider identity to be linked only once', () => {
    expect(uniqueIndexes(accounts)).toEqual(['accounts_provider_account_unique (provider_id,account_id)']);
  });

  it('defines verifications', () => {
    expect(getTableConfig(verifications).name).toBe('verifications');
    expect(describeColumns(verifications)).toEqual({
      id,
      identifier: 'identifier text not null',
      value: 'value text not null',
      expiresAt: `expires_at ${timestamptz} not null`,
      createdAt,
      updatedAt,
    });
    expect(indexedColumns(verifications)).toEqual(['identifier']);
  });

  it('defines twoFactors with the lockout columns', () => {
    expect(getTableConfig(twoFactors).name).toBe('two_factors');
    expect(describeColumns(twoFactors)).toEqual({
      id,
      secret: 'secret text not null',
      backupCodes: 'backup_codes text not null',
      userId: 'user_id uuid not null',
      verified: 'verified boolean default true',
      failedVerificationCount: 'failed_verification_count integer default 0',
      lockedUntil: `locked_until ${timestamptz}`,
    });
    expect(foreignKeys(twoFactors)).toEqual(['user_id -> users.id cascade']);
    expect(indexedColumns(twoFactors)).toEqual(['secret', 'user_id']);
  });

  it('allows one authenticator per person', () => {
    expect(uniqueIndexes(twoFactors)).toEqual(['two_factors_user_id_unique (user_id)']);
  });

  it('defines rateLimits', () => {
    expect(getTableConfig(rateLimits).name).toBe('rate_limits');
    expect(describeColumns(rateLimits)).toEqual({
      id,
      key: 'key text not null unique',
      count: 'count integer not null',
      lastRequest: 'last_request bigint not null',
    });
  });
});

describe('Pricing administration tables', () => {
  it('defines silverCategories with integer paise rates', () => {
    expect(getTableConfig(silverCategories).name).toBe('silver_categories');
    expect(describeColumns(silverCategories)).toEqual({
      id,
      name: 'name text not null unique',
      ratePaisePerGram: 'rate_paise_per_gram integer not null',
      purity: 'purity text not null',
      purityVerified: 'purity_verified boolean not null default false',
      finish: 'finish text not null',
      lines: 'lines jsonb not null',
      active: 'active boolean not null default true',
      version: 'version integer not null default 1',
      updatedAt,
    });
    expect(silverCategories.purity.enumValues).toEqual(['92.5', '80', '60', 'other']);
    expect(silverCategories.finish.enumValues).toEqual(['plain', 'oxidised', 'rose_gold']);
  });

  it('records old rate, new rate, who and when in silverRateHistory', () => {
    expect(getTableConfig(silverRateHistory).name).toBe('silver_rate_history');
    expect(describeColumns(silverRateHistory)).toEqual({
      id,
      categoryId: 'category_id uuid not null',
      oldRatePaisePerGram: 'old_rate_paise_per_gram integer',
      newRatePaisePerGram: 'new_rate_paise_per_gram integer not null',
      changedBy: 'changed_by uuid not null',
      changedAt: `changed_at ${timestamptz} not null default now()`,
    });
    expect(foreignKeys(silverRateHistory)).toEqual([
      'category_id -> silver_categories.id no action',
      'changed_by -> users.id no action',
    ]);
    expect(indexedColumns(silverRateHistory)).toEqual(['category_id']);
  });

  it('defines chargeTemplates', () => {
    expect(getTableConfig(chargeTemplates).name).toBe('charge_templates');
    expect(describeColumns(chargeTemplates)).toEqual({
      id,
      name: 'name text not null unique',
      lines: 'lines jsonb not null',
      version: 'version integer not null default 1',
      active: 'active boolean not null default true',
    });
  });

  it('allows only one pricingSettings row, with GST off and rounding to the nearest rupee', () => {
    const config = getTableConfig(pricingSettings);
    expect(config.name).toBe('pricing_settings');
    expect(describeColumns(pricingSettings)).toEqual({
      id: 'id integer pk default 1',
      roundingStepPaise: 'rounding_step_paise integer not null default 100',
      roundingMode: 'rounding_mode text not null default "nearest"',
      gstEnabled: 'gst_enabled boolean not null default false',
      gstRateBasisPoints: 'gst_rate_basis_points integer not null default 300',
      gstNumber: 'gst_number text',
      version: 'version integer not null default 1',
    });
    expect(config.checks.map((check) => new PgDialect().sqlToQuery(check.value).sql)).toEqual([
      '"pricing_settings"."id" = 1',
    ]);
  });

  it('defines changeRequests, pending until decided', () => {
    expect(getTableConfig(changeRequests).name).toBe('change_requests');
    expect(describeColumns(changeRequests)).toEqual({
      id,
      targetType: 'target_type text not null',
      targetId: 'target_id uuid',
      baseVersion: 'base_version integer not null default 0',
      before: 'before jsonb',
      after: 'after jsonb not null',
      status: 'status text not null default "pending"',
      requestedBy: 'requested_by uuid not null',
      decidedBy: 'decided_by uuid',
      note: 'note text',
      createdAt,
      decidedAt: `decided_at ${timestamptz}`,
    });
    expect(changeRequests.status.enumValues).toEqual(['pending', 'approved', 'rejected', 'superseded']);
    expect(changeRequests.targetType.enumValues).toEqual(['silver_category', 'charge_template']);
    expect(foreignKeys(changeRequests)).toEqual([
      'requested_by -> users.id no action',
      'decided_by -> users.id no action',
    ]);
    expect(indexedColumns(changeRequests)).toEqual(['status', 'target_type,target_id', 'target_type,target_id']);
  });

  it('allows only one pending request for each existing item', () => {
    // Requests that create something have no target id, and PostgreSQL never treats empty values as equal.
    expect(uniqueIndexes(changeRequests)).toEqual([
      `change_requests_pending_target_unique (target_type,target_id) where "change_requests"."status" = 'pending'`,
    ]);
  });
});

describe('Migrations', () => {
  const folder = new URL('../drizzle/', import.meta.url);
  const files = readdirSync(folder).filter((file) => file.endsWith('.sql')).sort();
  const statements = (file: string) =>
    readFileSync(new URL(file, folder), 'utf8')
      .split('--> statement-breakpoint')
      .map((statement) => statement.trim())
      .filter(Boolean);

  it('adds the stage 1 tables without changing or removing anything', () => {
    const stage1 = files.find((file) => file.startsWith('0002_'));
    expect(stage1).toBeDefined();
    const additive = [
      /^CREATE TABLE /,
      /^CREATE (UNIQUE )?INDEX /,
      /^ALTER TABLE "\w+" ADD CONSTRAINT "\w+" FOREIGN KEY /,
      // A new column on an existing table must be nullable or carry a default.
      /^ALTER TABLE "\w+" ADD COLUMN "\w+" [a-z ]+( DEFAULT \S+( NOT NULL)?)?;$/,
    ];
    const other = statements(stage1!).filter((statement) => !additive.some((rule) => rule.test(statement)));
    expect(other).toEqual([]);
  });

  it('adds the guide column in a new migration that only adds', () => {
    const guide = files.find((file) => file.startsWith('0003_'));
    expect(guide).toBeDefined();
    expect(statements(guide!)).toEqual(['ALTER TABLE "users" ADD COLUMN "guide_dismissed_at" timestamp with time zone;']);
  });
});
