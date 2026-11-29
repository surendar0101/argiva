import type { ChargeLine, RoundingRule } from '@argiva/pricing';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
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
});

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

export const changeTargetTypeEnum = ['silver_category', 'charge_template'] as const;
export type ChangeTargetType = (typeof changeTargetTypeEnum)[number];

export const changeStatusEnum = ['pending', 'approved', 'rejected', 'superseded'] as const;
export type ChangeStatus = (typeof changeStatusEnum)[number];

/** The values of a category or template, before or after a requested change. */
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
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (table) => [
    index('change_requests_status_idx').on(table.status),
    index('change_requests_target_idx').on(table.targetType, table.targetId),
    // One undecided request per item: supersede the older one before inserting a newer one.
    uniqueIndex('change_requests_pending_target_unique')
      .on(table.targetType, table.targetId)
      .where(sql`${table.status} = 'pending'`),
  ],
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
export type PricingSettings = typeof pricingSettings.$inferSelect;
export type NewPricingSettings = typeof pricingSettings.$inferInsert;
export type ChangeRequest = typeof changeRequests.$inferSelect;
export type NewChangeRequest = typeof changeRequests.$inferInsert;
