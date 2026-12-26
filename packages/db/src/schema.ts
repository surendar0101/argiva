import type { PieceState, PricingMethod, ProductState, SavedPrice, Tracking } from '@argiva/domain';
import type { ChargeLine, ChargeOverride, RoundingRule } from '@argiva/pricing';
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = ['owner', 'manager', 'catalog_editor', 'fulfilment', 'support'] as const;
export type UserRole = (typeof userRoleEnum)[number];

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  role: text('role', { enum: userRoleEnum }).notNull(),
  emailVerified: boolean('email_verified').default(false).notNull(),
  image: text('image'),
  active: boolean('active').default(true).notNull(),
  mustChangePassword: boolean('must_change_password').default(false).notNull(),
  twoFactorEnabled: boolean('two_factor_enabled').default(false),
  /** Wrong passwords since the last success or lock; written by the web app's sign-in, not by Better Auth. */
  failedSignInCount: integer('failed_sign_in_count').default(0).notNull(),
  /** Password sign-in is refused until this time after too many wrong passwords. */
  signInLockedUntil: timestamp('sign_in_locked_until', { withTimezone: true }),
  /** The person skipped the getting-started guide; empty means it is shown on the admin home page. */
  guideDismissedAt: timestamp('guide_dismissed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

const timestampTz = (name: string) => timestamp(name, { withTimezone: true });

/*
 * Sign-in tables for Better Auth 1.7. Property names are the library's field names, so keep them.
 * Ids come from the database because the library is configured to generate none (`generateId: 'uuid'`).
 */

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    expiresAt: timestampTz('expires_at').notNull(),
    token: text('token').notNull().unique(),
    createdAt: timestampTz('created_at').defaultNow().notNull(),
    updatedAt: timestampTz('updated_at').defaultNow().notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: uuid('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    /** Set when this session passed the authenticator step. */
    mfaVerifiedAt: timestampTz('mfa_verified_at'),
  },
  (table) => [index('sessions_user_id_idx').on(table.userId)],
);

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: uuid('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestampTz('access_token_expires_at'),
    refreshTokenExpiresAt: timestampTz('refresh_token_expires_at'),
    scope: text('scope'),
    /** Password hash for email and password sign-in; never the password itself. */
    password: text('password'),
    createdAt: timestampTz('created_at').defaultNow().notNull(),
    updatedAt: timestampTz('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('accounts_user_id_idx').on(table.userId),
    uniqueIndex('accounts_provider_account_unique').on(table.providerId, table.accountId),
  ],
);

export const verifications = pgTable(
  'verifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestampTz('expires_at').notNull(),
    createdAt: timestampTz('created_at').defaultNow().notNull(),
    updatedAt: timestampTz('updated_at').defaultNow().notNull(),
  },
  (table) => [index('verifications_identifier_idx').on(table.identifier)],
);

export const twoFactors = pgTable(
  'two_factors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    secret: text('secret').notNull(),
    backupCodes: text('backup_codes').notNull(),
    userId: uuid('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    verified: boolean('verified').default(true),
    failedVerificationCount: integer('failed_verification_count').default(0),
    lockedUntil: timestampTz('locked_until'),
  },
  (table) => [
    index('two_factors_secret_idx').on(table.secret),
    uniqueIndex('two_factors_user_id_unique').on(table.userId),
  ],
);

export const rateLimits = pgTable('rate_limits', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  /** Milliseconds since 1970. */
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

export const categories = pgTable('categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description'),
  displayOrder: integer('display_order').default(0).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const policyStatusEnum = ['draft', 'published'] as const;
export type PolicyStatus = (typeof policyStatusEnum)[number];

export type PolicyContentBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[]; ordered?: boolean };

export const policies = pgTable('policies', {
  slug: text('slug').primaryKey(),
  title: text('title').notNull(),
  content: jsonb('content').$type<PolicyContentBlock[]>().notNull(),
  status: text('status', { enum: policyStatusEnum }).default('draft').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const productStatusEnum = ['draft', 'published', 'archived'] as const;
export type ProductStatus = (typeof productStatusEnum)[number];

export const products = pgTable('products', {
  id: uuid('id').defaultRandom().primaryKey(),
  categoryId: uuid('category_id')
    .references(() => categories.id)
    .notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description').notNull(),
  careInstructions: text('care_instructions'),
  returnEligibility: text('return_eligibility'),
  searchTitle: text('search_title'),
  metaDescription: text('meta_description'),
  status: text('status', { enum: productStatusEnum }).default('draft').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const purityGradeEnum = ['92.5', '80', '60', 'other'] as const;
export type PurityGrade = (typeof purityGradeEnum)[number];

export const finishTypeEnum = ['plain', 'oxidised', 'rose_gold'] as const;
export type FinishType = (typeof finishTypeEnum)[number];

export const pricingModeEnum = ['fixed', 'silver_rate'] as const;
export type PricingMode = (typeof pricingModeEnum)[number];

export const productVariants = pgTable('product_variants', {
  id: uuid('id').defaultRandom().primaryKey(),
  productId: uuid('product_id')
    .references(() => products.id)
    .notNull(),
  sku: text('sku').notNull().unique(),
  name: text('name').notNull(),
  purity: text('purity', { enum: purityGradeEnum }).notNull(),
  purityVerified: boolean('purity_verified').default(false).notNull(),
  finish: text('finish', { enum: finishTypeEnum }).notNull(),
  weightGrams: numeric('weight_grams', { precision: 8, scale: 2 }).notNull(),
  dimensions: text('dimensions'),
  pricingMode: text('pricing_mode', { enum: pricingModeEnum }).notNull(),
  fixedPricePaise: bigint('fixed_price_paise', { mode: 'number' }),
  makingChargesPaise: integer('making_charges_paise').default(0).notNull(),
  stockQuantity: integer('stock_quantity').default(0).notNull(),
  isPair: boolean('is_pair').default(false).notNull(),
  displayOrder: integer('display_order').default(0).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const rateStatusEnum = ['pending', 'approved', 'rejected'] as const;
export type RateStatus = (typeof rateStatusEnum)[number];

export const silverRates = pgTable('silver_rates', {
  id: uuid('id').defaultRandom().primaryKey(),
  ratePerGramPaise: integer('rate_per_gram_paise').notNull(),
  effectiveDate: timestamp('effective_date', { withTimezone: true }).defaultNow().notNull(),
  createdBy: uuid('created_by')
    .references(() => users.id)
    .notNull(),
  approvedBy: uuid('approved_by').references(() => users.id),
  status: text('status', { enum: rateStatusEnum }).default('pending').notNull(),
  approvalReason: text('approval_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const orderStatusEnum = ['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof orderStatusEnum)[number];

export const orders = pgTable('orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  customerEmail: text('customer_email').notNull(),
  customerPhone: text('customer_phone').notNull(),
  customerName: text('customer_name').notNull(),
  shippingAddress: jsonb('shipping_address').notNull(),
  status: text('status', { enum: orderStatusEnum }).default('pending').notNull(),
  totalPaise: bigint('total_paise', { mode: 'number' }).notNull(),
  subtotalPaise: bigint('subtotal_paise', { mode: 'number' }).notNull(),
  shippingPaise: integer('shipping_paise').default(0).notNull(),
  taxPaise: integer('tax_paise').default(0).notNull(),
  packagingVideoUrl: text('packaging_video_url'),
  invoiceUrl: text('invoice_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export interface PricingSnapshotData {
  pricingMode: PricingMode;
  formulaVersion: string;
  weightGrams: number;
  purity: PurityGrade;
  purityVerified: boolean;
  baseRatePerGramPaise?: number | undefined;
  makingChargesPaise?: number | undefined;
  calculatedPricePaise: number;
  [key: string]: unknown;
}

export const orderItems = pgTable('order_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .references(() => orders.id)
    .notNull(),
  variantId: uuid('variant_id')
    .references(() => productVariants.id)
    .notNull(),
  sku: text('sku').notNull(),
  productName: text('product_name').notNull(),
  variantName: text('variant_name').notNull(),
  quantity: integer('quantity').notNull(),
  unitPricePaise: bigint('unit_price_paise', { mode: 'number' }).notNull(),
  totalPaise: bigint('total_paise', { mode: 'number' }).notNull(),
  pricingSnapshot: jsonb('pricing_snapshot').$type<PricingSnapshotData>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const reservationStatusEnum = ['reserved', 'completed', 'expired', 'released'] as const;
export type ReservationStatus = (typeof reservationStatusEnum)[number];

export const stockReservations = pgTable('stock_reservations', {
  id: uuid('id').defaultRandom().primaryKey(),
  variantId: uuid('variant_id')
    .references(() => productVariants.id)
    .notNull(),
  quantity: integer('quantity').notNull(),
  sessionId: text('session_id').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  status: text('status', { enum: reservationStatusEnum }).default('reserved').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  details: jsonb('details'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  // For the history screen, which reads the newest entries first.
  index('audit_logs_created_at_idx').on(table.createdAt.desc(), table.id.desc()),
  // For a field save, which reads one product's entries by the version they made (product-history.ts).
  // Nulls first is what a plain "order by ... desc" asks for.
  index('audit_logs_product_version_idx')
    .on(table.entityId, sql`((${table.details} ->> 'version')::int) desc nulls first`)
    .where(sql`${table.entityType} = 'product'`),
]);

export const silverCategories = pgTable('silver_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  ratePaisePerGram: integer('rate_paise_per_gram').notNull(),
  purity: text('purity', { enum: purityGradeEnum }).notNull(),
  purityVerified: boolean('purity_verified').default(false).notNull(),
  finish: text('finish', { enum: finishTypeEnum }).notNull(),
  lines: jsonb('lines').$type<ChargeLine[]>().notNull(),
  active: boolean('active').default(true).notNull(),
  /** Goes up by one on every change, so an out-of-date change can be refused. */
  version: integer('version').default(1).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const silverRateHistory = pgTable(
  'silver_rate_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    categoryId: uuid('category_id')
      .references(() => silverCategories.id)
      .notNull(),
    /** Empty for a category's first rate. */
    oldRatePaisePerGram: integer('old_rate_paise_per_gram'),
    newRatePaisePerGram: integer('new_rate_paise_per_gram').notNull(),
    changedBy: uuid('changed_by')
      .references(() => users.id)
      .notNull(),
    changedAt: timestamp('changed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('silver_rate_history_category_id_idx').on(table.categoryId)],
);

export const chargeTemplates = pgTable('charge_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  lines: jsonb('lines').$type<ChargeLine[]>().notNull(),
  version: integer('version').default(1).notNull(),
  active: boolean('active').default(true).notNull(),
});

export const roundingModeEnum = ['nearest', 'up'] as const;

/** At most one row (id 1). There is none until the owner first saves; readers use the same defaults. */
export const pricingSettings = pgTable(
  'pricing_settings',
  {
    id: integer('id').default(1).primaryKey(),
    roundingStepPaise: integer('rounding_step_paise').$type<RoundingRule['stepPaise']>().default(100).notNull(),
    roundingMode: text('rounding_mode', { enum: roundingModeEnum }).default('nearest').notNull(),
    gstEnabled: boolean('gst_enabled').default(false).notNull(),
    gstRateBasisPoints: integer('gst_rate_basis_points').default(300).notNull(),
    gstNumber: text('gst_number'),
    version: integer('version').default(1).notNull(),
  },
  (table) => [check('pricing_settings_single_row', sql`${table.id} = 1`)],
);

/**
 * The shop's own switches, as one row (id 1). There is none until the Owner first saves; readers
 * treat that as everything off. Ask on WhatsApp is the first: it can be on only with a number.
 */
export const shopSettings = pgTable(
  'shop_settings',
  {
    id: integer('id').default(1).primaryKey(),
    whatsappEnabled: boolean('whatsapp_enabled').default(false).notNull(),
    /** Digits only, with the country code (see normaliseWhatsapp); kept while the link is off. */
    whatsappNumber: text('whatsapp_number'),
    version: integer('version').default(1).notNull(),
  },
  (table) => [
    check('shop_settings_single_row', sql`${table.id} = 1`),
    check('shop_settings_whatsapp_needs_number', sql`${table.whatsappEnabled} = false OR ${table.whatsappNumber} IS NOT NULL`),
  ],
);

export const changeTargetTypeEnum = [
  'silver_category',
  'charge_template',
  'size_price',
  'piece_price',
  'product_offer',
  'size_offer',
  'piece_offer',
] as const;
export type ChangeTargetType = (typeof changeTargetTypeEnum)[number];

export const changeStatusEnum = ['pending', 'approved', 'rejected', 'superseded'] as const;
export type ChangeStatus = (typeof changeStatusEnum)[number];

/** The values of a category, template, price or offer, before or after a requested change. */
export type ChangeValues = Record<string, unknown>;

export const changeRequests = pgTable(
  'change_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    targetType: text('target_type', { enum: changeTargetTypeEnum }).notNull(),
    /** Empty when the request creates something new; `before` is then empty and `baseVersion` 0. */
    targetId: uuid('target_id'),
    baseVersion: integer('base_version').default(0).notNull(),
    before: jsonb('before').$type<ChangeValues>(),
    after: jsonb('after').$type<ChangeValues>().notNull(),
    status: text('status', { enum: changeStatusEnum }).default('pending').notNull(),
    requestedBy: uuid('requested_by')
      .references(() => users.id)
      .notNull(),
    decidedBy: uuid('decided_by').references(() => users.id),
    note: text('note'),
    /** Ties together the rate and price requests a Manager sent as one rate change; else empty. */
    batchId: uuid('batch_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (table) => [
    index('change_requests_status_idx').on(table.status),
    index('change_requests_target_idx').on(table.targetType, table.targetId),
    index('change_requests_batch_idx')
      .on(table.batchId)
      .where(sql`${table.batchId} is not null`),
    // One undecided request per item: supersede the older one before inserting a newer one.
    uniqueIndex('change_requests_pending_target_unique')
      .on(table.targetType, table.targetId)
      .where(sql`${table.status} = 'pending'`),
  ],
);

/*
 * Products, stock and prices (stage 2). These sit beside `products` and `product_variants`, which
 * the shop still reads. Weights are integer centigrams and money is integer paise.
 *
 * Sizes and pieces have two versions. `version` guards stock and details. `priceVersion` goes up only
 * when the saved price changes, so restocking or selling does not cancel a waiting price request.
 */

export const trackingEnum = ['piece', 'count'] as const satisfies readonly Tracking[];
export const pricingMethodEnum = ['piece_rate', 'calculator'] as const satisfies readonly PricingMethod[];
export const productStateEnum = ['draft', 'published', 'archived'] as const satisfies readonly ProductState[];
export const pieceStateEnum = ['waiting_price', 'available', 'sold', 'withdrawn'] as const satisfies readonly PieceState[];

/** What customers will see besides the price. */
export interface ShownFields {
  weight: boolean;
  perPair: boolean;
  /** Ids of the charge lines shown in the breakdown. */
  breakdownLineIds: string[];
}

export const sizeLists = pgTable('size_lists', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  /** Covers the list and its values: goes up by one on every change. */
  version: integer('version').default(1).notNull(),
});

export const sizeValues = pgTable(
  'size_values',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    listId: uuid('list_id')
      .references(() => sizeLists.id)
      .notNull(),
    label: text('label').notNull(),
    position: integer('position').notNull(),
    retired: boolean('retired').default(false).notNull(),
  },
  (table) => [uniqueIndex('size_values_list_label_unique').on(table.listId, table.label)],
);

export const occasions = pgTable('occasions', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  retired: boolean('retired').default(false).notNull(),
});

export const styles = pgTable('styles', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  retired: boolean('retired').default(false).notNull(),
});

export const catalogProducts = pgTable(
  'catalog_products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    categoryId: uuid('category_id')
      .references(() => categories.id)
      .notNull(),
    state: text('state', { enum: productStateEnum }).default('draft').notNull(),
    tracking: text('tracking', { enum: trackingEnum }).notNull(),
    method: text('method', { enum: pricingMethodEnum }).notNull(),
    /** Calculator products take rate, purity, finish and charges from here. */
    silverCategoryId: uuid('silver_category_id').references(() => silverCategories.id),
    /** Recorded on the product itself for piece rate. */
    purity: text('purity', { enum: purityGradeEnum }),
    purityVerified: boolean('purity_verified'),
    finish: text('finish', { enum: finishTypeEnum }),
    /** Empty means one size. */
    sizeListId: uuid('size_list_id').references(() => sizeLists.id),
    description: text('description'),
    careInstructions: text('care_instructions'),
    returnEligibility: text('return_eligibility'),
    dimensions: text('dimensions'),
    shippingWeightCentigrams: integer('shipping_weight_centigrams'),
    packageNote: text('package_note'),
    searchTitle: text('search_title'),
    searchDescription: text('search_description'),
    soldAsPair: boolean('sold_as_pair').default(false).notNull(),
    shownFields: jsonb('shown_fields')
      .$type<ShownFields>()
      .default({ weight: false, perPair: false, breakdownLineIds: [] })
      .notNull(),
    lineOverrides: jsonb('line_overrides').$type<ChargeOverride[]>().default([]).notNull(),
    /** Empty means the overall limit in `stockSettings`. */
    lowStockLimit: integer('low_stock_limit'),
    /** Piece codes are numbered from here and never reused. */
    nextPieceNumber: integer('next_piece_number').default(1).notNull(),
    version: integer('version').default(1).notNull(),
    createdAt: timestampTz('created_at').defaultNow().notNull(),
    updatedAt: timestampTz('updated_at').defaultNow().notNull(),
    publishedAt: timestampTz('published_at'),
    publishedBy: uuid('published_by').references(() => users.id),
    /**
     * Who last changed the product or one of its prices, offers, quantities or pieces; empty on a
     * product not changed since this was recorded. Not every such change raises `version`, so this
     * must not be used to name who raised it.
     */
    updatedBy: uuid('updated_by'),
    /** The state an archived product was in, so an Undo can put it back. */
    archivedFrom: text('archived_from', { enum: ['draft', 'published'] }),
    archivedAt: timestampTz('archived_at'),
  },
  (table) => [
    // The list is read newest change first and searched by any part of a name or code.
    index('catalog_products_name_trgm_idx').using('gin', sql`lower(${table.name}) gin_trgm_ops`),
    index('catalog_products_code_trgm_idx').using('gin', sql`lower(${table.code}) gin_trgm_ops`),
    // Nulls first is what a plain "order by ... desc" asks for, so the list can use this index.
    index('catalog_products_updated_at_idx').on(table.updatedAt.desc().nullsFirst(), table.id.desc().nullsFirst()),
    check(
      'catalog_products_calculator_silver',
      sql`${table.method} <> 'calculator' or ${table.silverCategoryId} is not null`,
    ),
    check(
      'catalog_products_piece_rate_silver',
      sql`${table.method} <> 'piece_rate' or (${table.purity} is not null and ${table.finish} is not null)`,
    ),
  ],
);

/** The saved price of a size or piece; all empty until one is saved. */
const priceColumns = () => ({
  priceBeforeGstPaise: bigint('price_before_gst_paise', { mode: 'number' }),
  priceFinalPaise: bigint('price_final_paise', { mode: 'number' }),
  priceHandSet: boolean('price_hand_set'),
  /** What the price was worked out from. */
  priceInput: jsonb('price_input').$type<SavedPrice['input']>(),
  pricedBy: uuid('priced_by').references(() => users.id),
  pricedAt: timestampTz('priced_at'),
});

type PriceColumn = 'priceBeforeGstPaise' | 'priceFinalPaise' | 'priceHandSet' | 'priceInput';

/** A price is saved whole or not at all. */
const priceComplete = (name: string, table: Record<PriceColumn, AnyPgColumn>) =>
  check(
    name,
    sql`num_nonnulls(${table.priceBeforeGstPaise}, ${table.priceFinalPaise}, ${table.priceHandSet}, ${table.priceInput}) in (0, 4)`,
  );

export const catalogProductSizes = pgTable(
  'catalog_product_sizes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .references(() => catalogProducts.id)
      .notNull(),
    /** Empty for the one size of a product without a size list. */
    sizeValueId: uuid('size_value_id').references(() => sizeValues.id),
    quantity: integer('quantity').default(0).notNull(),
    weightCentigrams: integer('weight_centigrams'),
    ...priceColumns(),
    /** Guards stock and details. */
    version: integer('version').default(1).notNull(),
    /** Goes up only when the saved price changes. */
    priceVersion: integer('price_version').default(1).notNull(),
  },
  (table) => [
    // Empty size values count as equal, so a product has at most one "one size" row.
    unique('catalog_product_sizes_product_value_unique').on(table.productId, table.sizeValueId).nullsNotDistinct(),
    // The target of the pieces' key on size and product together.
    unique('catalog_product_sizes_id_product_unique').on(table.id, table.productId),
    check('catalog_product_sizes_quantity_not_negative', sql`${table.quantity} >= 0`),
    priceComplete('catalog_product_sizes_price_complete', table),
  ],
);

export const catalogPieces = pgTable(
  'catalog_pieces',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .references(() => catalogProducts.id)
      .notNull(),
    sizeId: uuid('size_id').notNull(),
    code: text('code').notNull().unique(),
    weightCentigrams: integer('weight_centigrams'),
    state: text('state', { enum: pieceStateEnum }).notNull(),
    /** Applied after the product's changes. */
    lineOverrides: jsonb('line_overrides').$type<ChargeOverride[]>().default([]).notNull(),
    ...priceColumns(),
    /** Guards stock and details. */
    version: integer('version').default(1).notNull(),
    /** Goes up only when the saved price changes. */
    priceVersion: integer('price_version').default(1).notNull(),
  },
  (table) => [
    // On both columns, so a piece cannot use another product's size.
    foreignKey({
      name: 'catalog_pieces_size_product_fk',
      columns: [table.sizeId, table.productId],
      foreignColumns: [catalogProductSizes.id, catalogProductSizes.productId],
    }),
    index('catalog_pieces_product_id_idx').on(table.productId),
    index('catalog_pieces_size_id_idx').on(table.sizeId),
    priceComplete('catalog_pieces_price_complete', table),
    // The target of the photos' keys on piece and product together.
    unique('catalog_pieces_id_product_unique').on(table.id, table.productId),
  ],
);

/**
 * An offer on a product (a percentage off every size and piece), a size or a piece (a price before
 * GST): at most one each, and the most specific running one wins. Removing an offer keeps the row
 * with both values empty, so `version` keeps counting up and a waiting request is judged against it.
 * Whether it applies today is worked out when it is read (domain `offers.ts`).
 */
export const catalogOffers = pgTable(
  'catalog_offers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id').references(() => catalogProducts.id, { onDelete: 'cascade' }),
    sizeId: uuid('size_id').references(() => catalogProductSizes.id, { onDelete: 'cascade' }),
    pieceId: uuid('piece_id').references(() => catalogPieces.id, { onDelete: 'cascade' }),
    /** Product only: the percentage off, in basis points. */
    percentBasisPoints: integer('percent_basis_points'),
    /** Size or piece only: the offer price before GST, in paise. */
    priceBeforeGstPaise: bigint('price_before_gst_paise', { mode: 'number' }),
    /** Whole days in India time, 'YYYY-MM-DD'. Empty means no limit. */
    startsOn: date('starts_on', { mode: 'string' }),
    endsOn: date('ends_on', { mode: 'string' }),
    version: integer('version').default(1).notNull(),
    updatedBy: uuid('updated_by').references(() => users.id),
    updatedAt: timestampTz('updated_at').defaultNow().notNull(),
  },
  (table) => [
    unique('catalog_offers_product_unique').on(table.productId),
    unique('catalog_offers_size_unique').on(table.sizeId),
    unique('catalog_offers_piece_unique').on(table.pieceId),
    check('catalog_offers_one_target', sql`num_nonnulls(${table.productId}, ${table.sizeId}, ${table.pieceId}) = 1`),
    // A percentage belongs to a product, a price to a size or piece; neither means removed.
    check(
      'catalog_offers_value_kind',
      sql`(${table.percentBasisPoints} is null or ${table.productId} is not null) and (${table.priceBeforeGstPaise} is null or ${table.productId} is null)`,
    ),
    check('catalog_offers_percent_range', sql`${table.percentBasisPoints} between 1 and 9999`),
    check('catalog_offers_price_positive', sql`${table.priceBeforeGstPaise} > 0`),
    check('catalog_offers_dates_order', sql`${table.endsOn} >= ${table.startsOn}`),
  ],
);

export const catalogPhotos = pgTable(
  'catalog_photos',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .references(() => catalogProducts.id)
      .notNull(),
    /** Empty for the product's own photos. */
    pieceId: uuid('piece_id'),
    /** Order among the product's own photos, or one piece's, starting at 0. */
    position: integer('position').notNull(),
    /** `photos/<productId>/<uuid>`; each size is stored at `<keyPrefix>/<width>.webp`. */
    keyPrefix: text('key_prefix').notNull().unique(),
    /** Of the largest stored size; the smaller widths follow from `width`. */
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    alt: text('alt').notNull(),
    /** A stand-in picture, not of the real piece. Never shown, nor allowed to publish, on the live site. */
    sample: boolean('sample').default(false).notNull(),
    createdBy: uuid('created_by')
      .references(() => users.id)
      .notNull(),
    createdAt: timestampTz('created_at').defaultNow().notNull(),
  },
  (table) => [
    // On both columns, so a photo cannot be of another product's piece. Not checked without a piece.
    foreignKey({
      name: 'catalog_photos_piece_product_fk',
      columns: [table.pieceId, table.productId],
      foreignColumns: [catalogPieces.id, catalogPieces.productId],
    }),
    // The target of the uploads' key on replaced photo and product together.
    unique('catalog_photos_id_product_unique').on(table.id, table.productId),
    // Positions are not unique, so photos can be reordered one row at a time.
    index('catalog_photos_product_piece_position_idx').on(table.productId, table.pieceId, table.position),
    check('catalog_photos_position_not_negative', sql`${table.position} >= 0`),
    check('catalog_photos_size_positive', sql`${table.width} > 0 and ${table.height} > 0`),
  ],
);

/** An upload that was started and not yet finished. It counts towards the limit until it expires. */
export const catalogPhotoUploads = pgTable(
  'catalog_photo_uploads',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .references(() => catalogProducts.id)
      .notNull(),
    pieceId: uuid('piece_id'),
    /** Where the browser puts the original: `pending/<uuid>`. */
    key: text('key').notNull().unique(),
    contentType: text('content_type').notNull(),
    bytes: integer('bytes').notNull(),
    createdBy: uuid('created_by')
      .references(() => users.id)
      .notNull(),
    expiresAt: timestampTz('expires_at').notNull(),
    /** Set when the new file is to take an existing photo's place. */
    replacesPhotoId: uuid('replaces_photo_id'),
  },
  (table) => [
    foreignKey({
      name: 'catalog_photo_uploads_piece_product_fk',
      columns: [table.pieceId, table.productId],
      foreignColumns: [catalogPieces.id, catalogPieces.productId],
    }),
    // Removing a photo drops its waiting replacement. Emptying the column instead would turn the
    // replacement into an extra photo.
    foreignKey({
      name: 'catalog_photo_uploads_replaces_product_fk',
      columns: [table.replacesPhotoId, table.productId],
      foreignColumns: [catalogPhotos.id, catalogPhotos.productId],
    }).onDelete('cascade'),
    index('catalog_photo_uploads_product_piece_idx').on(table.productId, table.pieceId),
    index('catalog_photo_uploads_expires_at_idx').on(table.expiresAt),
    check('catalog_photo_uploads_bytes_positive', sql`${table.bytes} > 0`),
  ],
);

export const catalogProductOccasions = pgTable(
  'catalog_product_occasions',
  {
    productId: uuid('product_id')
      .references(() => catalogProducts.id)
      .notNull(),
    occasionId: uuid('occasion_id')
      .references(() => occasions.id)
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.productId, table.occasionId] })],
);

export const catalogProductStyles = pgTable(
  'catalog_product_styles',
  {
    productId: uuid('product_id')
      .references(() => catalogProducts.id)
      .notNull(),
    styleId: uuid('style_id')
      .references(() => styles.id)
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.productId, table.styleId] })],
);

/** At most one row (id 1). There is none until someone first saves; readers use the same default. */
export const stockSettings = pgTable(
  'stock_settings',
  {
    id: integer('id').default(1).primaryKey(),
    lowStockLimit: integer('low_stock_limit').default(1).notNull(),
  },
  (table) => [check('stock_settings_single_row', sql`${table.id} = 1`)],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
export type Policy = typeof policies.$inferSelect;
export type NewPolicy = typeof policies.$inferInsert;
export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
export type ProductVariant = typeof productVariants.$inferSelect;
export type NewProductVariant = typeof productVariants.$inferInsert;
export type SilverRate = typeof silverRates.$inferSelect;
export type NewSilverRate = typeof silverRates.$inferInsert;
export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
export type OrderItem = typeof orderItems.$inferSelect;
export type NewOrderItem = typeof orderItems.$inferInsert;
export type StockReservation = typeof stockReservations.$inferSelect;
export type NewStockReservation = typeof stockReservations.$inferInsert;
export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type Verification = typeof verifications.$inferSelect;
export type TwoFactor = typeof twoFactors.$inferSelect;
export type RateLimit = typeof rateLimits.$inferSelect;
export type SilverCategory = typeof silverCategories.$inferSelect;
export type NewSilverCategory = typeof silverCategories.$inferInsert;
export type SilverRateHistory = typeof silverRateHistory.$inferSelect;
export type NewSilverRateHistory = typeof silverRateHistory.$inferInsert;
export type ChargeTemplate = typeof chargeTemplates.$inferSelect;
export type NewChargeTemplate = typeof chargeTemplates.$inferInsert;
export type ShopSettings = typeof shopSettings.$inferSelect;
export type PricingSettings = typeof pricingSettings.$inferSelect;
export type NewPricingSettings = typeof pricingSettings.$inferInsert;
export type ChangeRequest = typeof changeRequests.$inferSelect;
export type NewChangeRequest = typeof changeRequests.$inferInsert;
export type SizeList = typeof sizeLists.$inferSelect;
export type SizeValue = typeof sizeValues.$inferSelect;
export type Occasion = typeof occasions.$inferSelect;
export type Style = typeof styles.$inferSelect;
export type CatalogProduct = typeof catalogProducts.$inferSelect;
export type NewCatalogProduct = typeof catalogProducts.$inferInsert;
export type CatalogProductSize = typeof catalogProductSizes.$inferSelect;
export type NewCatalogProductSize = typeof catalogProductSizes.$inferInsert;
export type CatalogPiece = typeof catalogPieces.$inferSelect;
export type NewCatalogPiece = typeof catalogPieces.$inferInsert;
export type StockSettings = typeof stockSettings.$inferSelect;
export type CatalogPhoto = typeof catalogPhotos.$inferSelect;
export type NewCatalogPhoto = typeof catalogPhotos.$inferInsert;
export type CatalogPhotoUpload = typeof catalogPhotoUploads.$inferSelect;
export type NewCatalogPhotoUpload = typeof catalogPhotoUploads.$inferInsert;

/**
 * One row for each token a screen has used, so the same save arriving twice (a double tap, or a
 * retry after a lost answer) is done once. Kept for a day; see the web app's once.ts.
 */
export const adminOnce = pgTable(
  'admin_once',
  {
    token: uuid('token').primaryKey(),
    userId: uuid('user_id').notNull(),
    action: text('action').notNull(),
    /** What the first call answered; written in the same transaction as the token. */
    answer: jsonb('answer').$type<object>(),
    createdAt: timestampTz('created_at').defaultNow().notNull(),
  },
  (table) => [index('admin_once_created_at_idx').on(table.createdAt)],
);
