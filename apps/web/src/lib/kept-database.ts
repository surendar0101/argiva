/**
 * Where changes that are not saved yet are kept on a device (modules/products/saves), and who is
 * signed in on it. Both live here so that signing in and out can clear them without loading a screen
 * module. Nothing here throws to the person: signing out must not depend on the browser's storage.
 */

/** What this file needs of a kept change; the rest is `KeptChange` (modules/products/saves). */
export interface KeptRow {
  key: string;
  person: string;
  space: string;
  productId: string;
  productName?: string;
  field?: string;
  order: number;
}

const DATABASE = 'argiva.admin.kept';
const STORE = 'changes';
/** `person|time`: the person is empty after signing out, and the time makes every note a change. */
export const PERSON_KEY = 'argiva.admin.person';
/** Told to this tab when the note changes; other tabs get the browser's `storage` event. */
export const PERSON_EVENT = 'argiva:person';
/** Told to this tab when a kept change has been removed. */
export const KEPT_REMOVED_EVENT = 'argiva:kept-removed';
/** Noted while a sign-out is on its way: nothing is sent, and nothing is removed yet. */
export const LEAVING = '?';

export function deviceDatabase(): IDBFactory | null {
  try {
    return globalThis.indexedDB ?? null;
  } catch {
    return null;
  }
}

function deviceNotes(): Storage | null {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function openKeptDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DATABASE, 1);
    request.onupgradeneeded = () => void request.result.createObjectStore(STORE, { keyPath: 'key' });
    request.onsuccess = () => {
      // A newer version of the app in another tab must not wait for this one.
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(new Error('Changes cannot be kept: the database did not open.'));
    request.onblocked = () => reject(new Error('Changes cannot be kept: the database is in use.'));
  });
}

/** One transaction. `work` makes its requests at once and returns how to read the result at the end. */
export function runKept<T>(db: IDBDatabase, mode: IDBTransactionMode, work: (store: IDBObjectStore) => () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const failed = () => reject(new Error('Changes cannot be kept: the database refused.'));
    transaction.onerror = failed;
    transaction.onabort = failed;
    const result = work(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(result());
  });
}

/** Removes the kept changes that match. */
export async function removeKept(factory: IDBFactory | null, matches: (row: KeptRow) => boolean): Promise<void> {
  if (!factory) return;
  try {
    const db = await openKeptDatabase(factory);
    await runKept(db, 'readwrite', (store) => {
      const all = store.getAll();
      all.onsuccess = () => {
        for (const row of all.result as KeptRow[]) if (matches(row)) store.delete(row.key);
      };
      return () => undefined;
    });
    db.close();
  } catch {
    // Nothing can be read from a database that cannot be written, and the next sign-in tries again.
  }
}

/** Removes every kept change, or every one that is not `keep`'s. */
export const clearKeptChanges = (factory: IDBFactory | null, keep?: string) => removeKept(factory, (row) => row.person !== keep);

/** This person's kept changes, in the order they were made. */
export async function listKept(factory: IDBFactory | null, person: string): Promise<KeptRow[]> {
  if (!factory) return [];
  try {
    const db = await openKeptDatabase(factory);
    const rows = await runKept(db, 'readonly', (store) => {
      const all = store.getAll();
      return () => all.result as KeptRow[];
    });
    db.close();
    return rows.filter((row) => row.person === person).sort((a, b) => a.order - b.order);
  } catch {
    return [];
  }
}

/** Null when not known; empty after signing out. */
export function currentPerson(storage: Pick<Storage, 'getItem'> | null = deviceNotes()): string | null {
  try {
    return storage?.getItem(PERSON_KEY)?.split('|')[0] ?? null;
  } catch {
    return null;
  }
}

function note(storage: Pick<Storage, 'setItem' | 'removeItem'> | null, person: string): void {
  try {
    storage?.setItem(PERSON_KEY, `${person}|${Date.now()}`);
  } catch {
    // An old name left behind would be worse than none.
    try {
      storage?.removeItem(PERSON_KEY);
    } catch {
      // Open pages are not told; the server still refuses a save for someone else.
    }
  }
  try {
    window.dispatchEvent(new Event(PERSON_EVENT));
  } catch {
    // Drawn on the server: nobody to tell.
  }
}

/** For every signed-in screen: nobody else's changes stay on a shared phone. */
export function noteSignedIn(person: string, storage: Storage | null = deviceNotes(), factory = deviceDatabase()): void {
  // After signing out nothing is this person's either, in case removing it was cut off.
  const signedOut = currentPerson(storage) === '';
  note(storage, person);
  void clearKeptChanges(factory, signedOut ? undefined : person);
}

export function noteSignedOut(storage: Storage | null = deviceNotes(), factory = deviceDatabase()): void {
  note(storage, '');
  void clearKeptChanges(factory);
}

/** Sign out has been tapped. The result is for when it fails: the person is noted again. */
export function noteLeaving(storage: Storage | null = deviceNotes()): () => void {
  const person = currentPerson(storage);
  note(storage, LEAVING);
  // Not known before is not known after: an empty name would read as signed out.
  // A second tap must not put the first one's note back.
  return () => {
    if (person && person !== LEAVING) note(storage, person);
  };
}
