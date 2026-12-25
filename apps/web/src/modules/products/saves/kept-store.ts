import { KEPT_REMOVED_EVENT, openKeptDatabase, runKept } from '../../../lib/kept-database';
import type { FieldName } from '../../../server/admin/product-fields';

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
  field: FieldName;
  base: unknown;
  value: unknown;
  token: string;
  /** The version the screen showed when this was kept. */
  seenVersion: number;
  /** When it was typed, to show the person. */
  at: number;
  /** Which change came first. The device's clock may be wrong or be set back, so it is counted. */
  order: number;
  /** To name the product on other screens while the change waits. */
  productName?: string;
  /** Why it was refused. */
  message?: string;
  /** An earlier kept value that met newer typing: the person has yet to choose between them. */
  earlier?: unknown;
  /** Refused, or the product moved: kept, but not sent again unless the person asks. */
  held?: boolean;
  /** A save that may have reached the server without an answer. It is sent again before `value`. */
  sent?: { value: unknown; base: unknown; token: string; seenVersion?: number };
}

export interface KeptStore {
  list(space: KeptChange['space'], productId: string): Promise<KeptChange[]>;
  /**
   * The last written stays. `replaces`, where given, says whether a change already there may be
   * written over: a tab without the lock must not write over the other tab's. False when it was not
   * written for that reason; a database that does not work is told by `working`.
   */
  put(change: KeptChange, replaces?: (token: string) => boolean): Promise<boolean>;
  /** Only while it still has that token, so that newer typing elsewhere is not removed. */
  remove(space: KeptChange['space'], productId: string, field: FieldName, token: string): Promise<void>;
  /** This person's. */
  clear(): Promise<void>;
  removeOthers(): Promise<void>;
  working(): boolean;
  subscribe(listener: () => void): () => void;
}

type Row = KeptChange & { key: string };
const keyOf = (person: string, space: string, productId: string, field: string) => JSON.stringify([person, space, productId, field]);

export function createKeptStore({ factory, person }: { factory: IDBFactory | null; person: string }): KeptStore {
  // True until something has really failed, so the server and the browser first draw the same.
  let working = true;
  const listeners = new Set<() => void>();
  let database: Promise<IDBDatabase> | null = null;

  function failed() {
    if (!working) return;
    working = false;
    for (const listener of listeners) listener();
  }

  async function run<T>(fallback: T, mode: IDBTransactionMode, work: (store: IDBObjectStore) => () => T): Promise<T> {
    if (!factory) {
      failed();
      return fallback;
    }
    // A second go with a new connection: the browser may have closed the one in hand.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      // Everything waits on the same promise, so the transactions start in the order asked for.
      const opened = (database ??= openKeptDatabase(factory));
      try {
        return await runKept(await opened, mode, work);
      } catch {
        if (database === opened) database = null;
      }
    }
    failed();
    return fallback;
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
        .sort((a, b) => a.order - b.order)
        .map((row) => {
          // The key is how the row is filed, and no part of the change.
          const change: KeptChange & { key?: string } = { ...row };
          delete change.key;
          return change;
        });
    },
    put(change, replaces) {
      if (change.person !== person) return Promise.resolve(true);
      const key = keyOf(person, change.space, change.productId, change.field);
      return run(true, 'readwrite', (store) => {
        const current = store.get(key);
        let written = true;
        current.onsuccess = () => {
          const kept = current.result as Row | undefined;
          if (!kept || !replaces || replaces(kept.token)) store.put({ ...change, key });
          else written = false;
        };
        return () => written;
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
      }).then(() => {
        if (typeof window !== 'undefined') window.dispatchEvent(new Event(KEPT_REMOVED_EVENT));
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
