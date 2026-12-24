// Reads for pages: no transaction, no locks, and few waits. Runs against the throwaway Postgres.
import * as schema from '@argiva/db';
import { users } from '@argiva/db';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { catalogFixtures, db, NOWHERE, ok, priceColumns } from '../../../test/catalog-fixtures';
import { countTrips } from '../../../test/count-trips';
import { integrationDatabaseUrl } from '../../../test/integration-database';
import { loadChoices } from '../../components/admin/products/open-product';
import { listPendingRequests } from './change-requests';
import { readGuide } from './guide';
import { listOffers, saveOffer } from './offers';
import { countPriceReview } from './price-review';
import { stop } from './pricing-shared';
import { getProduct, listProducts } from './product-reads';
import { readFor } from './read';

const f = catalogFixtures('read');
beforeAll(() => f.setUp());
afterAll(() => f.tearDown());
afterEach(() => vi.restoreAllMocks());

/** A calculator product by piece, with a size, a piece, an offer and a waiting price: the longest read. */
async function fullProduct() {
  const { product, size } = await f.withSize(f.calculator(), priceColumns);
  const piece = await f.addPiece(product.id, size.id, { ...priceColumns });
  ok(await saveOffer(f.owner, { target: { type: 'product', id: product.id }, expectedVersion: 0, offer: { percentBasisPoints: 500, startsOn: null, endsOn: null } }));
  await f.pendingRequest('piece_price', piece.id);
  return { product, size, piece };
}

/** A read that finds nothing. */
const missing = () => new Promise<never>(() => stop('not_found'));

describe('readFor', () => {
  const work = () => Promise.resolve({ ok: true as const, secret: 'data' });
  const read = (viewer: typeof f.owner) => readFor({ db }, viewer, 'products.price', work);

  it('gives the data to someone who may have it', async () => {
    expect(await read(f.owner)).toEqual({ ok: true, secret: 'data' });
  });

  it.each([
    ['switched off', { active: false }],
    ['waiting to change a password', { mustChangePassword: true }],
    ['demoted', { role: 'catalog_editor' as const }],
  ])('refuses a person %s and gives no data', async (_name, change) => {
    const person = await f.addPerson('owner');
    await db.update(users).set(change).where(eq(users.id, person.id));
    const result = await read(person);
    expect(result).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(result).not.toHaveProperty('secret');
  });

  it('refuses before it says that something does not exist', async () => {
    const person = await f.addPerson('owner');
    await db.update(users).set({ active: false }).where(eq(users.id, person.id));
    expect(await readFor({ db }, person, 'products.view', missing)).toMatchObject({ reason: 'forbidden' });
    expect(await getProduct(person, NOWHERE)).toMatchObject({ reason: 'forbidden' });
    expect(await listOffers(person, NOWHERE)).toMatchObject({ reason: 'forbidden' });
  });

  it('turns a refusal thrown by the work into the answer', async () => {
    expect(await readFor({ db }, f.owner, 'products.view', missing)).toMatchObject({ ok: false, reason: 'not_found' });
  });

  it('gives the role stored in the database, not the viewer’s', async () => {
    const person = await f.addPerson('catalog_editor');
    expect(await readFor({ db }, { ...person, role: 'owner' }, 'products.view', (_db, role) => role)).toBe('catalog_editor');
  });

  it('says unavailable for a database error and logs only a code', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await readFor({ db }, f.owner, 'products.view', async (reader) =>
      reader.select().from(users).where(eq(users.id, 'secret-value')),
    );
    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(log.mock.calls).toEqual([['pricing admin: the read failed', '22P02']]);
  });

  it('sends no begin and locks no row', async () => {
    const { product } = await fullProduct();
    const sent: string[] = [];
    const client = postgres(integrationDatabaseUrl, { max: 5, prepare: false, debug: (_c, query) => void sent.push(query) });
    const deps = { db: drizzle(client, { schema }) };
    try {
      ok(await getProduct(f.owner, product.id, deps));
      ok(await listOffers(f.owner, product.id, deps));
      const choices = await loadChoices(f.owner, deps);
      expect(choices.ok).toBe(true);
      ok(await readGuide(f.owner, deps));
    } finally {
      await client.end();
    }
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.filter((query) => /\bbegin\b|for share|pg_advisory/i.test(query))).toEqual([]);
  });
});

describe('a product read while a size and its piece are being added', () => {
  /** The database as it was for the sizes: the answer lacks the size with this id. */
  function without(sizeId: string) {
    const older = (query: object): object =>
      new Proxy(query, {
        get(target, key) {
          const value: unknown = Reflect.get(target, key, target);
          if (typeof value !== 'function') return value;
          if (key === 'then') {
            return (done: (rows: unknown) => unknown, failed: (error: unknown) => unknown) =>
              (target as PromiseLike<{ size: { id: string } }[]>).then((rows) => done(rows.filter(({ size }) => size.id !== sizeId)), failed);
          }
          return (...args: unknown[]) => older(value.apply(target, args) as object);
        },
      });
    const select = (fields?: Record<string, never>) => {
      if (!fields) return db.select();
      // Only the sizes of a product are asked for with their labels.
      return 'size' in fields && 'label' in fields ? older(db.select(fields)) : db.select(fields);
    };
    return { db: { select } as unknown as typeof db };
  }

  it('leaves out the piece whose size was not read', async () => {
    const { product, size } = await f.withSize(f.calculator({ sizeListId: f.listId }), { sizeValueId: f.size12 });
    const piece = await f.addPiece(product.id, size.id);
    const later = await f.addSize(product.id, { sizeValueId: f.size14 });
    await f.addPiece(product.id, later.id);
    const read = ok(await getProduct(f.owner, product.id, without(later.id))).product;
    expect(read.sizes.map((one) => one.id)).toEqual([size.id]);
    expect(read.pieces.map((one) => one.id)).toEqual([piece.id]);
  });
});

describe('waits for the database', () => {
  it.each([
    ['getProduct', 3, (id: string) => countTrips((deps) => getProduct(f.owner, id, deps))],
    ['listOffers', 2, (id: string) => countTrips((deps) => listOffers(f.owner, id, deps))],
    ['loadChoices', 2, () => countTrips((deps) => loadChoices(f.owner, deps))],
    ['readGuide', 2, () => countTrips((deps) => readGuide(f.owner, deps))],
  ])('%s takes at most %i', async (name, most, count) => {
    const { product } = await fullProduct();
    const trips = await count(product.id);
    console.log(`trips: ${name} ${trips}`);
    expect(trips).toBeLessThanOrEqual(most);
  });
});

describe('the pool of five', () => {
  it('finishes the Home page’s reads run side by side, several visits at once', async () => {
    await fullProduct();
    const home = () => Promise.all([readGuide(f.owner), listPendingRequests(f.owner), listProducts(f.owner), countPriceReview(f.owner)]);
    const visits = await Promise.all([home(), home(), home()]);
    expect(visits.flat().every((read) => read.ok)).toBe(true);
  });
});
