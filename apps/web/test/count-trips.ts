// Counts how many times a read has to wait for the database, one wait after another.
import * as schema from '@argiva/db';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import type { PricingDeps } from '../src/server/admin/pricing-shared';
import { integrationDatabaseUrl } from './integration-database';

/** How long nothing new must be sent before the answers are handed back together. */
const QUIET_MS = 25;

/**
 * The longest chain of queries that waited for one another. Answers are held back until everything
 * sent has been answered, then handed over together: each handover is one trip. A transaction's
 * `begin` and `commit` are a trip each. Uses the integration database, with a pool of five.
 */
export async function countTrips(run: (deps: PricingDeps) => Promise<unknown>): Promise<number> {
  const client = postgres(integrationDatabaseUrl, { max: 5, prepare: false });
  let trips = 0;
  let running = 0;
  let held: (() => void)[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const answered = (release: () => void) => {
    held.push(release);
    running -= 1;
    if (running) return;
    timer = setTimeout(() => {
      trips += 1;
      const ready = held;
      held = [];
      for (const one of ready) one();
    }, QUIET_MS);
  };
  const trip = <T>(send: () => PromiseLike<T>) =>
    new Promise<T>((resolve, reject) => {
      running += 1;
      clearTimeout(timer);
      send().then(
        (value) => answered(() => resolve(value)),
        (error: Error) => answered(() => reject(error)),
      );
    });

  // Drizzle sends through `unsafe` (perhaps with `.values()`) and `begin`; both are counted here.
  type Then = (done: (value: unknown) => unknown, failed: (error: unknown) => unknown) => unknown;
  const thenable = (send: () => PromiseLike<unknown>): { then: Then } => ({
    then: (done, failed) => trip(send).then(done, failed),
  });
  const counted = <S extends object>(sql: S): S =>
    new Proxy(sql, {
      get(target, key) {
        const real = target as unknown as postgres.TransactionSql & postgres.Sql;
        if (key === 'unsafe') {
          return (text: string, params: never[]) =>
            Object.assign(thenable(() => real.unsafe(text, params)), {
              values: () => thenable(() => real.unsafe(text, params).values()),
            });
        }
        if (key === 'begin') {
          return (work: (tx: postgres.TransactionSql) => Promise<unknown>) =>
            real.begin(async (tx) => {
              await trip(() => Promise.resolve());
              const result = await work(counted(tx));
              await trip(() => Promise.resolve());
              return result;
            });
        }
        return Reflect.get(target, key);
      },
    });

  try {
    await run({ db: drizzle(counted(client), { schema }) });
    return trips;
  } finally {
    await client.end();
  }
}
