import { openKeptDatabase, runKept } from '../../../lib/kept-database';

/**
 * Changes not saved yet, kept on the device, one for each person, space, product and field. It holds
 * only what the person typed and the value they started from. Every read and write is limited to the
 * person it was made for. Nothing here fails: where the browser has no database, or refuses it,
 * `working` turns false and saving goes on without.
 */

export interface KeptChange {
  person: string;
  space: 'real' | 'practice';
  productId: string;
  field: string;
  base: unknown;
  value: unknown;
  token: string;
  /** The version the screen showed when this was kept. */
  seenVersion: number;
  at: number;
  /** Refused, or the product moved: kept, but not sent again unless the person asks. */
  held?: boolean;
  /** A save that may have reached the server without an answer. It is sent again before `value`. */
  sent?: { value: unknown; base: unknown; token: string };
}

export interface KeptStore {
  list(space: KeptChange['space'], productId: string): Promise<KeptChange[]>;
  put(change: KeptChange): Promise<void>;
  /** Only while it still has that token, so that newer typing elsewhere is not removed. */
  remove(space: KeptChange['space'], productId: string, field: string, token: string): Promise<void>;
  /** This person's. */
  clear(): Promise<void>;
  removeOthers(): Promise<void>;
  working(): boolean;
  subscribe(listener: () => void): () => void;
}

type Row = KeptChange & { key: string };
const keyOf = (person: string, space: string, productId: string, field: string) => JSON.stringify([person, space, productId, field]);

export function createKeptStore({ factory, person }: { factory: IDBFactory | null; person: string }): KeptStore {
  let working = factory !== null;
  const listeners = new Set<() => void>();
  let database: Promise<IDBDatabase> | null = null;

  async function run<T>(fallback: T, mode: IDBTransactionMode, work: (store: IDBObjectStore) => () => T): Promise<T> {
    if (!factory) return fallback;
    try {
      // Everything waits on the same promise, so the transactions start in the order asked for.
      database ??= openKeptDatabase(factory);
      return await runKept(await database, mode, work);
    } catch {
      if (working) {
        working = false;
        for (const listener of listeners) listener();
      }
      return fallback;
    }
  }

  const removeWhere = (matches: (row: Row) => boolean) =>
    run(undefined, 'readwrite', (store) => {
      const all = store.getAll();
      all.onsuccess = () => {
        for (const row of all.result as Row[]) if (matches(row)) store.delete(row.key);
      };
      return () => undefined;
    });

  return {
    async list(space, productId) {
      const rows = await run<Row[]>([], 'readonly', (store) => {
        const all = store.getAll();
        return () => all.result as Row[];
      });
      return rows
        .filter((row) => row.person === person && row.space === space && row.productId === productId)
        .sort((a, b) => a.at - b.at)
        .map((row) => {
          // The key is how the row is filed, and no part of the change.
          const change: KeptChange & { key?: string } = { ...row };
          delete change.key;
          return change;
        });
    },
    put(change) {
      if (change.person !== person) return Promise.resolve();
      const key = keyOf(person, change.space, change.productId, change.field);
      return run(undefined, 'readwrite', (store) => {
        const current = store.get(key);
        current.onsuccess = () => {
          const kept = current.result as Row | undefined;
          if (!kept || kept.at <= change.at) store.put({ ...change, key });
        };
        return () => undefined;
      });
    },
    remove(space, productId, field, token) {
      const key = keyOf(person, space, productId, field);
      return run(undefined, 'readwrite', (store) => {
        const current = store.get(key);
        current.onsuccess = () => {
          if ((current.result as Row | undefined)?.token === token) store.delete(key);
        };
        return () => undefined;
      });
    },
    clear: () => removeWhere((row) => row.person === person),
    removeOthers: () => removeWhere((row) => row.person !== person),
    working: () => working,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
