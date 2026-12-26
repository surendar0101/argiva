import { readdirSync, readFileSync } from 'node:fs';
import { getTableColumns, is, SQL } from 'drizzle-orm';
import { getTableConfig, PgDialect, type PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import {
  accounts,
  adminOnce,
  auditLogs,
  catalogPhotos,
  catalogPhotoUploads,
  catalogPieces,
  catalogProductOccasions,
  catalogProducts,
  catalogProductSizes,
  catalogProductStyles,
  categories,
  changeRequests,
  chargeTemplates,
  occasions,
  pricingSettings,
  rateLimits,
  sessions,
  silverCategories,
  silverRateHistory,
  sizeLists,
  sizeValues,
  stockSettings,
  styles,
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
    const names = (list: { name: string }[]) => list.map((column) => column.name).join(',');
    return `${names(columns)} -> ${getTableConfig(foreignTable).name}.${names(foreignColumns)} ${key.onDelete}`;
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
      batchId: 'batch_id uuid',
      createdAt,
      decidedAt: `decided_at ${timestamptz}`,
    });
    expect(changeRequests.status.enumValues).toEqual(['pending', 'approved', 'rejected', 'superseded']);
    expect(changeRequests.targetType.enumValues).toEqual([
      'silver_category',
      'charge_template',
      'size_price',
      'piece_price',
      'product_offer',
      'size_offer',
      'piece_offer',
    ]);
    expect(foreignKeys(changeRequests)).toEqual([
      'requested_by -> users.id no action',
      'decided_by -> users.id no action',
    ]);
    expect(indexedColumns(changeRequests)).toEqual(['status', 'target_type,target_id', 'batch_id', 'target_type,target_id']);
  });

  it('allows only one pending request for each existing item', () => {
    // Requests that create something have no target id, and PostgreSQL never treats empty values as equal.
    expect(uniqueIndexes(changeRequests)).toEqual([
      `change_requests_pending_target_unique (target_type,target_id) where "change_requests"."status" = 'pending'`,
    ]);
  });
});

/** `name: expression` for each check constraint. */
function checks(table: PgTable): string[] {
  return getTableConfig(table).checks.map((check) => `${check.name}: ${new PgDialect().sqlToQuery(check.value).sql}`);
}

/** `name (columns)` for each unique constraint. */
function uniqueConstraints(table: PgTable): string[] {
  return getTableConfig(table).uniqueConstraints.map(
    (unique) => `${unique.name} (${unique.columns.map((column) => column.name).join(',')})`,
  );
}

const priceColumns = {
  priceBeforeGstPaise: 'price_before_gst_paise bigint',
  priceFinalPaise: 'price_final_paise bigint',
  priceHandSet: 'price_hand_set boolean',
  priceInput: 'price_input jsonb',
  pricedBy: 'priced_by uuid',
  pricedAt: `priced_at ${timestamptz}`,
};

const priceCheck = (table: string) =>
  `${table}_price_complete: num_nonnulls("${table}"."price_before_gst_paise", "${table}"."price_final_paise", "${table}"."price_hand_set", "${table}"."price_input") in (0, 4)`;

const version = 'version integer not null default 1';
const priceVersion = 'price_version integer not null default 1';

describe('Catalog and stock tables', () => {
  it('defines size lists and their ordered values', () => {
    expect(getTableConfig(sizeLists).name).toBe('size_lists');
    expect(describeColumns(sizeLists)).toEqual({ id, name: 'name text not null unique', version });
    expect(getTableConfig(sizeValues).name).toBe('size_values');
    expect(describeColumns(sizeValues)).toEqual({
      id,
      listId: 'list_id uuid not null',
      label: 'label text not null',
      position: 'position integer not null',
      retired: 'retired boolean not null default false',
    });
    expect(foreignKeys(sizeValues)).toEqual(['list_id -> size_lists.id no action']);
    expect(uniqueIndexes(sizeValues)).toEqual(['size_values_list_label_unique (list_id,label)']);
  });

  it('defines occasions and styles', () => {
    for (const [table, name] of [[occasions, 'occasions'], [styles, 'styles']] as const) {
      expect(getTableConfig(table).name).toBe(name);
      expect(describeColumns(table)).toEqual({
        id,
        name: 'name text not null unique',
        retired: 'retired boolean not null default false',
      });
    }
  });

  it('defines catalogProducts as drafts with a unique code', () => {
    expect(getTableConfig(catalogProducts).name).toBe('catalog_products');
    expect(describeColumns(catalogProducts)).toEqual({
      id,
      code: 'code text not null unique',
      name: 'name text not null',
      categoryId: 'category_id uuid not null',
      state: 'state text not null default "draft"',
      tracking: 'tracking text not null',
      method: 'method text not null',
      silverCategoryId: 'silver_category_id uuid',
      purity: 'purity text',
      purityVerified: 'purity_verified boolean',
      finish: 'finish text',
      sizeListId: 'size_list_id uuid',
      description: 'description text',
      careInstructions: 'care_instructions text',
      returnEligibility: 'return_eligibility text',
      dimensions: 'dimensions text',
      shippingWeightCentigrams: 'shipping_weight_centigrams integer',
      packageNote: 'package_note text',
      searchTitle: 'search_title text',
      searchDescription: 'search_description text',
      soldAsPair: 'sold_as_pair boolean not null default false',
      shownFields: 'shown_fields jsonb not null default {"weight":false,"perPair":false,"breakdownLineIds":[]}',
      lineOverrides: 'line_overrides jsonb not null default []',
      lowStockLimit: 'low_stock_limit integer',
      nextPieceNumber: 'next_piece_number integer not null default 1',
      version,
      createdAt,
      updatedAt,
      publishedAt: `published_at ${timestamptz}`,
      publishedBy: 'published_by uuid',
      updatedBy: 'updated_by uuid',
      archivedFrom: 'archived_from text',
      archivedAt: 'archived_at timestamp with time zone',
    });
    expect(catalogProducts.state.enumValues).toEqual(['draft', 'published', 'archived']);
    expect(catalogProducts.tracking.enumValues).toEqual(['piece', 'count']);
    expect(catalogProducts.method.enumValues).toEqual(['piece_rate', 'calculator']);
    expect(catalogProducts.purity.enumValues).toEqual(['92.5', '80', '60', 'other']);
    expect(catalogProducts.finish.enumValues).toEqual(['plain', 'oxidised', 'rose_gold']);
    expect(foreignKeys(catalogProducts)).toEqual([
      'category_id -> categories.id no action',
      'silver_category_id -> silver_categories.id no action',
      'size_list_id -> size_lists.id no action',
      'published_by -> users.id no action',
    ]);
    expect(checks(catalogProducts)).toEqual([
      `catalog_products_calculator_silver: "catalog_products"."method" <> 'calculator' or "catalog_products"."silver_category_id" is not null`,
      `catalog_products_piece_rate_silver: "catalog_products"."method" <> 'piece_rate' or ("catalog_products"."purity" is not null and "catalog_products"."finish" is not null)`,
    ]);
  });

  it('indexes products for the list: by the newest change, and by parts of the name or code', () => {
    const dialect = new PgDialect();
    const indexes = getTableConfig(catalogProducts).indexes.map(({ config }) => ({
      name: config.name,
      method: config.method,
      on: config.columns.map((column) =>
        is(column, SQL)
          ? dialect.sqlToQuery(column).sql
          : `${(column as { name: string }).name} ${(column as { indexConfig: { order: string } }).indexConfig.order}`,
      ),
    }));
    expect(indexes).toEqual([
      { name: 'catalog_products_name_trgm_idx', method: 'gin', on: ['lower("catalog_products"."name") gin_trgm_ops'] },
      { name: 'catalog_products_code_trgm_idx', method: 'gin', on: ['lower("catalog_products"."code") gin_trgm_ops'] },
      { name: 'catalog_products_updated_at_idx', method: 'btree', on: ['updated_at desc', 'id desc'] },
    ]);
  });

  it('defines adminOnce, one row for each token a screen has used', () => {
    expect(getTableConfig(adminOnce).name).toBe('admin_once');
    expect(describeColumns(adminOnce)).toEqual({
      token: 'token uuid pk',
      userId: 'user_id uuid not null',
      action: 'action text not null',
      answer: 'answer jsonb',
      createdAt: 'created_at timestamp with time zone not null default now()',
    });
  });

  it('defines catalogProductSizes with a quantity that cannot go below zero', () => {
    expect(getTableConfig(catalogProductSizes).name).toBe('catalog_product_sizes');
    expect(describeColumns(catalogProductSizes)).toEqual({
      id,
      productId: 'product_id uuid not null',
      sizeValueId: 'size_value_id uuid',
      quantity: 'quantity integer not null default 0',
      weightCentigrams: 'weight_centigrams integer',
      ...priceColumns,
      version,
      priceVersion,
    });
    expect(foreignKeys(catalogProductSizes)).toEqual([
      'product_id -> catalog_products.id no action',
      'size_value_id -> size_values.id no action',
      'priced_by -> users.id no action',
    ]);
    expect(
      getTableConfig(catalogProductSizes).uniqueConstraints.map(
        (unique) => `${unique.name} (${unique.columns.map((column) => column.name).join(',')}) ${unique.nullsNotDistinct}`,
      ),
    ).toEqual([
      'catalog_product_sizes_product_value_unique (product_id,size_value_id) true',
      // The target of the pieces' key on size and product together.
      'catalog_product_sizes_id_product_unique (id,product_id) false',
    ]);
    expect(checks(catalogProductSizes)).toEqual([
      'catalog_product_sizes_quantity_not_negative: "catalog_product_sizes"."quantity" >= 0',
      priceCheck('catalog_product_sizes'),
    ]);
  });

  it('defines catalogPieces with a unique code', () => {
    expect(getTableConfig(catalogPieces).name).toBe('catalog_pieces');
    expect(describeColumns(catalogPieces)).toEqual({
      id,
      productId: 'product_id uuid not null',
      sizeId: 'size_id uuid not null',
      code: 'code text not null unique',
      weightCentigrams: 'weight_centigrams integer',
      state: 'state text not null',
      lineOverrides: 'line_overrides jsonb not null default []',
      ...priceColumns,
      version,
      priceVersion,
    });
    expect(catalogPieces.state.enumValues).toEqual(['waiting_price', 'available', 'sold', 'withdrawn']);
    expect(foreignKeys(catalogPieces)).toEqual([
      'product_id -> catalog_products.id no action',
      'priced_by -> users.id no action',
      'size_id,product_id -> catalog_product_sizes.id,product_id no action',
    ]);
    expect(indexedColumns(catalogPieces)).toEqual(['product_id', 'size_id']);
    expect(checks(catalogPieces)).toEqual([priceCheck('catalog_pieces')]);
    // The target of the photos' keys on piece and product together.
    expect(uniqueConstraints(catalogPieces)).toEqual(['catalog_pieces_id_product_unique (id,product_id)']);
  });

  it('defines catalogPhotos, ordered, with files of their own', () => {
    expect(getTableConfig(catalogPhotos).name).toBe('catalog_photos');
    expect(describeColumns(catalogPhotos)).toEqual({
      id,
      productId: 'product_id uuid not null',
      pieceId: 'piece_id uuid',
      position: 'position integer not null',
      keyPrefix: 'key_prefix text not null unique',
      width: 'width integer not null',
      height: 'height integer not null',
      alt: 'alt text not null',
      sample: 'sample boolean not null default false',
      createdBy: 'created_by uuid not null',
      createdAt,
    });
    expect(foreignKeys(catalogPhotos)).toEqual([
      'product_id -> catalog_products.id no action',
      'created_by -> users.id no action',
      'piece_id,product_id -> catalog_pieces.id,product_id no action',
    ]);
    expect(uniqueConstraints(catalogPhotos)).toEqual(['catalog_photos_id_product_unique (id,product_id)']);
    expect(indexedColumns(catalogPhotos)).toEqual(['product_id,piece_id,position']);
    expect(uniqueIndexes(catalogPhotos)).toEqual([]);
    expect(checks(catalogPhotos)).toEqual([
      'catalog_photos_position_not_negative: "catalog_photos"."position" >= 0',
      'catalog_photos_size_positive: "catalog_photos"."width" > 0 and "catalog_photos"."height" > 0',
    ]);
  });

  it('defines catalogPhotoUploads, which expire and may name the photo they replace', () => {
    expect(getTableConfig(catalogPhotoUploads).name).toBe('catalog_photo_uploads');
    expect(describeColumns(catalogPhotoUploads)).toEqual({
      id,
      productId: 'product_id uuid not null',
      pieceId: 'piece_id uuid',
      key: 'key text not null unique',
      contentType: 'content_type text not null',
      bytes: 'bytes integer not null',
      createdBy: 'created_by uuid not null',
      expiresAt: `expires_at ${timestamptz} not null`,
      replacesPhotoId: 'replaces_photo_id uuid',
    });
    expect(foreignKeys(catalogPhotoUploads)).toEqual([
      'product_id -> catalog_products.id no action',
      'created_by -> users.id no action',
      'piece_id,product_id -> catalog_pieces.id,product_id no action',
      // A removed photo takes its waiting replacement with it.
      'replaces_photo_id,product_id -> catalog_photos.id,product_id cascade',
    ]);
    expect(indexedColumns(catalogPhotoUploads)).toEqual(['product_id,piece_id', 'expires_at']);
    expect(checks(catalogPhotoUploads)).toEqual([
      'catalog_photo_uploads_bytes_positive: "catalog_photo_uploads"."bytes" > 0',
    ]);
  });

  it('links each product to an occasion or style once', () => {
    for (const [table, name, column, target] of [
      [catalogProductOccasions, 'catalog_product_occasions', 'occasion_id', 'occasions'],
      [catalogProductStyles, 'catalog_product_styles', 'style_id', 'styles'],
    ] as const) {
      const config = getTableConfig(table);
      expect(config.name).toBe(name);
      expect(config.primaryKeys[0]!.columns.map((c) => c.name)).toEqual(['product_id', column]);
      expect(foreignKeys(table)).toEqual([
        'product_id -> catalog_products.id no action',
        `${column} -> ${target}.id no action`,
      ]);
    }
  });

  it('allows only one stockSettings row, warning at one item', () => {
    expect(getTableConfig(stockSettings).name).toBe('stock_settings');
    expect(describeColumns(stockSettings)).toEqual({
      id: 'id integer pk default 1',
      lowStockLimit: 'low_stock_limit integer not null default 1',
    });
    expect(checks(stockSettings)).toEqual(['stock_settings_single_row: "stock_settings"."id" = 1']);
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

  const additive = [
    /^CREATE TABLE /,
    /^CREATE (UNIQUE )?INDEX /,
    /^ALTER TABLE "\w+" ADD CONSTRAINT "\w+" FOREIGN KEY /,
    // A new column on an existing table must be nullable or carry a default.
    /^ALTER TABLE "\w+" ADD COLUMN "\w+" [a-z ]+( DEFAULT \S+( NOT NULL)?)?;$/,
  ];
  const notAdditive = (file: string) =>
    statements(file).filter((statement) => !additive.some((rule) => rule.test(statement)));

  it('adds the stage 1 tables without changing or removing anything', () => {
    const stage1 = files.find((file) => file.startsWith('0002_'));
    expect(stage1).toBeDefined();
    expect(notAdditive(stage1!)).toEqual([]);
  });

  it('adds the guide column in a new migration that only adds', () => {
    const guide = files.find((file) => file.startsWith('0003_'));
    expect(guide).toBeDefined();
    expect(statements(guide!)).toEqual(['ALTER TABLE "users" ADD COLUMN "guide_dismissed_at" timestamp with time zone;']);
  });

  it('only creates the catalog and stock tables, leaving every existing table alone', () => {
    const catalog = files.find((file) => file.startsWith('0004_'));
    expect(catalog).toBeDefined();
    expect(notAdditive(catalog!)).toEqual([]);
    const sql = statements(catalog!);
    const created = sql.flatMap((statement) => /^CREATE TABLE "(\w+)"/.exec(statement)?.[1] ?? []);
    expect(created.sort()).toEqual([
      'catalog_pieces',
      'catalog_product_occasions',
      'catalog_product_sizes',
      'catalog_product_styles',
      'catalog_products',
      'occasions',
      'size_lists',
      'size_values',
      'stock_settings',
      'styles',
    ]);
    // Constraints and indexes are added to the new tables only.
    const changed = sql.flatMap(
      (statement) => /^(?:ALTER TABLE|CREATE (?:UNIQUE )?INDEX "\w+" ON) "(\w+)"/.exec(statement)?.[1] ?? [],
    );
    expect(changed.filter((table) => !created.includes(table))).toEqual([]);
  });

  it('adds the photo tables and publishing columns, changing nothing that exists', () => {
    const photos = files.find((file) => file.startsWith('0005_'));
    expect(photos).toBeDefined();
    const sql = statements(photos!);
    const created = sql.flatMap((statement) => /^CREATE TABLE "(\w+)"/.exec(statement)?.[1] ?? []);
    expect(created.sort()).toEqual(['catalog_photo_uploads', 'catalog_photos']);

    // What touches a table that was already there, in full. The pieces' new unique rule includes
    // their primary key, so no existing or later row can break it.
    const onExisting = sql.filter((statement) => {
      const table = /^(?:ALTER TABLE|CREATE (?:UNIQUE )?INDEX "\w+" ON) "(\w+)"/.exec(statement)?.[1];
      return table !== undefined && !created.includes(table);
    });
    expect(onExisting.sort()).toEqual([
      'ALTER TABLE "catalog_pieces" ADD CONSTRAINT "catalog_pieces_id_product_unique" UNIQUE("id","product_id");',
      'ALTER TABLE "catalog_products" ADD COLUMN "published_at" timestamp with time zone;',
      'ALTER TABLE "catalog_products" ADD COLUMN "published_by" uuid;',
      'ALTER TABLE "catalog_products" ADD CONSTRAINT "catalog_products_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;',
    ]);
    expect(notAdditive(photos!).filter((statement) => !onExisting.includes(statement))).toEqual([]);

    // A key can only point at columns that are already unique.
    const unique = sql.findIndex((statement) => statement.includes('"catalog_pieces_id_product_unique"'));
    const firstUse = sql.findIndex((statement) => statement.includes('REFERENCES "public"."catalog_pieces"'));
    expect(unique).toBeLessThan(firstUse);
  });

  it('adds the offers table and an audit index in a new migration that only adds', () => {
    const offers = files.find((file) => file.startsWith('0006_'));
    expect(offers).toBeDefined();
    expect(notAdditive(offers!)).toEqual([]);
    const sql = statements(offers!);
    expect(sql.flatMap((statement) => /^CREATE TABLE "(\w+)"/.exec(statement)?.[1] ?? [])).toEqual(['catalog_offers']);
    // The only thing that touches an existing table is the history screen's index.
    const onExisting = sql.filter((statement) => /"audit_logs"/.test(statement));
    expect(onExisting).toHaveLength(1);
    expect(onExisting[0]).toMatch(/^CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs" USING btree \("created_at" DESC NULLS LAST,"id" DESC NULLS LAST\);$/);
  });

  it('adds the one-time tokens, the product columns and the list indexes, changing nothing that exists', () => {
    const list = files.find((file) => file.startsWith('0010_'));
    expect(list).toBeDefined();
    expect(notAdditive(list!)).toEqual([]);
    const sql = statements(list!);
    expect(sql.flatMap((statement) => /^CREATE TABLE "(\w+)"/.exec(statement)?.[1] ?? [])).toEqual(['admin_once']);
    expect(sql.filter((statement) => statement.startsWith('ALTER TABLE')).sort()).toEqual([
      'ALTER TABLE "catalog_products" ADD COLUMN "archived_at" timestamp with time zone;',
      'ALTER TABLE "catalog_products" ADD COLUMN "archived_from" text;',
      'ALTER TABLE "catalog_products" ADD COLUMN "updated_by" uuid;',
    ]);
  });

  it('adds only the index for reading one product’s History by version', () => {
    const history = files.find((file) => file.startsWith('0011_'));
    expect(history).toBeDefined();
    expect(statements(history!)).toEqual([
      `CREATE INDEX "audit_logs_product_version_idx" ON "audit_logs" USING btree ("entity_id",(("details" ->> 'version')::int) desc nulls first) WHERE "audit_logs"."entity_type" = 'product';`,
    ]);
  });
});
