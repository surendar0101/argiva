/**
 * Products written straight into the test database, complete enough to publish. Their photos are
 * rows only: tests that need a picture on screen upload one.
 */
import {
  catalogPhotos,
  catalogPieces,
  catalogProducts,
  catalogProductSizes,
  categories,
  silverCategories,
} from '@argiva/db';
import { randomUUID } from 'node:crypto';
import type { TestDatabase } from './test-people';

export interface SeedKind {
  tracking: 'piece' | 'count';
  method: 'piece_rate' | 'calculator';
}

/** The four kinds of product. */
export const KINDS: readonly SeedKind[] = [
  { tracking: 'piece', method: 'piece_rate' },
  { tracking: 'count', method: 'piece_rate' },
  { tracking: 'piece', method: 'calculator' },
  { tracking: 'count', method: 'calculator' },
];

const PRICE = {
  priceBeforeGstPaise: 80000,
  priceFinalPaise: 80000,
  priceHandSet: true,
  priceInput: {
    method: 'piece_rate' as const,
    typedPricePaise: 80000,
    rounding: { stepPaise: 100 as const, mode: 'nearest' as const },
    gst: { enabled: false, rateBasisPoints: 300 },
  },
};

export interface SeedOptions extends SeedKind {
  /** Makes every name and code of this product its own. */
  tag: string;
  /** The person the photos are recorded for. */
  createdBy: string;
  /** How many photos of the product itself; none by default. */
  photos?: number;
  /** Leave out the care instructions, so that something is missing. */
  withoutCare?: boolean;
  /** Priced and in stock; a draft with no price yet if false. */
  priced?: boolean;
}

export async function seedProduct(db: TestDatabase, options: SeedOptions) {
  const { tag, tracking, method, createdBy, photos = 0, withoutCare = false, priced = true } = options;
  const [category] = await db.select().from(categories).limit(1);
  const silver =
    method === 'calculator'
      ? (
          await db
            .insert(silverCategories)
            .values({ name: `Seed silver ${tag}`, ratePaisePerGram: 10000, purity: '92.5', finish: 'plain', lines: [] })
            .returning()
        )[0]!
      : null;
  const code = `SD-${tag}`.toUpperCase();
  const [product] = await db
    .insert(catalogProducts)
    .values({
      name: `Seed ${method} ${tracking} ${tag}`,
      code,
      categoryId: category!.id,
      tracking,
      method,
      ...(silver ? { silverCategoryId: silver.id } : { purity: '92.5' as const, finish: 'plain' as const }),
      description: 'A product for the browser tests.',
      careInstructions: withoutCare ? null : 'Keep dry.',
    })
    .returning();
  const [size] = await db
    .insert(catalogProductSizes)
    .values({ productId: product!.id, weightCentigrams: method === 'calculator' ? 1000 : null, quantity: 2, ...(priced && tracking === 'count' ? PRICE : {}) })
    .returning();
  const pieces =
    tracking === 'piece'
      ? await db
          .insert(catalogPieces)
          .values({
            productId: product!.id,
            sizeId: size!.id,
            code: `${code}-1`,
            weightCentigrams: method === 'calculator' ? 1000 : null,
            state: priced ? 'available' : 'waiting_price',
            ...(priced ? PRICE : {}),
          })
          .returning()
      : [];
  const photoRows = [];
  for (let position = 0; position < photos; position += 1) {
    const [row] = await db
      .insert(catalogPhotos)
      .values({
        productId: product!.id,
        position,
        keyPrefix: `photos/${product!.id}/${randomUUID()}`,
        width: 900,
        height: 600,
        alt: `${product!.name}, photo ${position + 1}`,
        createdBy,
      })
      .returning();
    photoRows.push(row!);
  }
  return { product: product!, size: size!, pieces, photos: photoRows };
}
