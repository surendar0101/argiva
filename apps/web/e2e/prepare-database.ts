// Rebuilds the two throwaway test databases and readies the built server.
import { cpSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { catalogProducts, catalogProductSizes, categories, getDb, policies, seedDatabase } from '@argiva/db';
import { runMigrations } from '@argiva/db/migrate';
import { eq } from 'drizzle-orm';
import postgres from 'postgres';
import { assertTestDatabaseUrl } from './database-guard';
import { databaseUrl, EMPTY_DATABASE, FULL_DATABASE, LOGS_DATABASE, POSTGRES_URL } from './databases.mjs';
import { addPerson, openTestDatabase, SEEDED_PEOPLE } from './test-people';

const webRoot = fileURLToPath(new URL('..', import.meta.url));

/** What the shop specs look at. The code, lower case, is the address: /products/test-fixed-chain. */
const TEST_PRODUCTS = [
  { name: 'Test Fixed Chain', code: 'TEST-FIXED-CHAIN', category: 'chains-and-pendants', finalPaise: 150000, finish: 'plain' },
  { name: 'Test Second Chain', code: 'TEST-SECOND-CHAIN', category: 'chains-and-pendants', finalPaise: 250000, finish: 'oxidised' },
  { name: 'Test Rate Anklet', code: 'TEST-RATE-ANKLET', category: 'anklets', finalPaise: null, finish: 'oxidised' },
] as const;

async function recreate(name: string): Promise<void> {
  assertTestDatabaseUrl(databaseUrl(name));
  const admin = postgres(`${POSTGRES_URL}/postgres`, { max: 1, onnotice: () => {} });
  try {
    await admin`drop database if exists ${admin(name)} with (force)`;
    await admin`create database ${admin(name)}`;
  } finally {
    await admin.end();
  }
}

async function prepare(name: string): Promise<void> {
  await recreate(name);
  const url = databaseUrl(name);
  const db = getDb(url);

  // Twice on purpose: every deploy repeats both steps, so repeating them must change nothing.
  for (let round = 0; round < 2; round++) {
    await runMigrations(url);
    await seedDatabase(db);
  }

  const counts = [(await db.select().from(categories)).length, (await db.select().from(policies)).length];
  if (counts.join() !== '6,8') {
    throw new Error(`Reference data is wrong after repeating the seed: ${counts.join()} (expected 6,8)`);
  }
}

/** Published straight into the new tables: one size by count, 5 in stock, no photos. Never priced if `finalPaise` is null. */
async function addTestProducts(): Promise<void> {
  const db = getDb(databaseUrl(FULL_DATABASE));

  for (const item of TEST_PRODUCTS) {
    const [category] = await db.select().from(categories).where(eq(categories.slug, item.category));
    if (!category) throw new Error(`Missing reference category ${item.category}`);

    const [product] = await db
      .insert(catalogProducts)
      .values({
        code: item.code,
        name: item.name,
        categoryId: category.id,
        state: 'published',
        publishedAt: new Date(),
        tracking: 'count',
        method: 'piece_rate',
        purity: '92.5',
        purityVerified: true,
        finish: item.finish,
        description: 'A product that exists only in the browser tests.',
      })
      .returning({ id: catalogProducts.id });

    await db.insert(catalogProductSizes).values({
      productId: product!.id,
      quantity: 5,
      ...(item.finalPaise === null
        ? {}
        : {
            priceBeforeGstPaise: item.finalPaise,
            priceFinalPaise: item.finalPaise,
            priceHandSet: true,
            priceInput: {
              method: 'piece_rate' as const,
              typedPricePaise: item.finalPaise,
              rounding: { stepPaise: 100 as const, mode: 'nearest' as const },
              gst: { enabled: false, rateBasisPoints: 300 },
            },
          }),
    });
  }
}

/** An Owner, a Manager and a Catalog Editor, each with an authenticator already set up. */
async function addTestPeople(): Promise<void> {
  const { db, close } = openTestDatabase();
  try {
    for (const person of Object.values(SEEDED_PEOPLE)) await addPerson(db, person);
  } finally {
    await close();
  }
}

/** Next's standalone output leaves static files out; copy them beside the server. */
function copyStaticFiles(): void {
  const standalone = `${webRoot}.next/standalone/apps/web`;
  if (!existsSync(`${standalone}/server.js`)) {
    throw new Error('No production build found. Run `pnpm build` first.');
  }
  cpSync(`${webRoot}.next/static`, `${standalone}/.next/static`, { recursive: true });
  cpSync(`${webRoot}public`, `${standalone}/public`, { recursive: true });
}

copyStaticFiles();
await prepare(FULL_DATABASE);
await prepare(EMPTY_DATABASE);
await prepare(LOGS_DATABASE);
await addTestProducts();
await addTestPeople();
console.log('✓ Test databases ready');
// getDb(url) pools are not closed by closeDb(), so end the process explicitly.
process.exit(0);
