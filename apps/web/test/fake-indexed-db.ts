/**
 * The few parts of IndexedDB that the kept changes use, in memory. It keeps the two things the code
 * relies on: transactions run one after another in the order they were made, and what is stored is a
 * copy. It cannot show what a real browser does with space, private windows or a closing page.
 */
export interface FakeFailures {
  /** Opening fails, or waits for another tab to let go. */
  open?: 'error' | 'blocked';
  /** Every transaction stops with an error, as a full disk does. */
  full?: boolean;
  /** Asking for a transaction throws, as after the browser drops the database. */
  dropped?: boolean;
  /** The same, the next time only. */
  droppedOnce?: boolean;
}

type Callback = (() => void) | null;

export function fakeIndexedDb() {
  const stores = new Map<string, { keyPath: string; rows: Map<string, unknown> }>();
  const failures: FakeFailures = {};
  let created = false;
  let queue: Promise<void> = Promise.resolve();

  function transaction() {
    const steps: (() => void)[] = [];
    const tx = { oncomplete: null as Callback, onerror: null as Callback, onabort: null as Callback, objectStore };
    queue = queue.then(
      () =>
        new Promise<void>((done) => {
          queueMicrotask(() => {
            if (failures.full) {
              tx.onabort?.();
              return done();
            }
            // A request made from another's answer is added while this runs, and runs too.
            for (let i = 0; i < steps.length; i += 1) steps[i]!();
            tx.oncomplete?.();
            done();
          });
        }),
    );

    function objectStore(name: string) {
      const store = stores.get(name)!;
      const request = (work: () => unknown) => {
        const made = { result: undefined as unknown, onsuccess: null as Callback };
        steps.push(() => {
          made.result = work();
          made.onsuccess?.();
        });
        return made;
      };
      return {
        get: (key: string) => request(() => structuredClone(store.rows.get(key))),
        getAll: () => request(() => structuredClone([...store.rows.values()])),
        put: (row: Record<string, unknown>) => {
          const copy = structuredClone(row);
          return request(() => void store.rows.set(copy[store.keyPath] as string, copy));
        },
        delete: (key: string) => request(() => void store.rows.delete(key)),
      };
    }
    return tx;
  }

  const db = {
    createObjectStore: (name: string, options: { keyPath: string }) => {
      stores.set(name, { keyPath: options.keyPath, rows: new Map() });
    },
    transaction: () => {
      if (failures.dropped || failures.droppedOnce) {
        failures.droppedOnce = false;
        throw new Error('InvalidStateError');
      }
      return transaction();
    },
    close: () => {},
    onversionchange: null as Callback,
  };

  const factory = {
    open: () => {
      const request = {
        result: db,
        onupgradeneeded: null as Callback,
        onsuccess: null as Callback,
        onerror: null as Callback,
        onblocked: null as Callback,
      };
      queueMicrotask(() => {
        if (failures.open === 'error') return request.onerror?.();
        if (failures.open === 'blocked') return request.onblocked?.();
        if (!created) request.onupgradeneeded?.();
        created = true;
        request.onsuccess?.();
      });
      return request;
    },
  };

  return {
    factory: factory as unknown as IDBFactory,
    failures,
    /** Everything stored, as the browser holds it. */
    rows: () => [...stores.values()].flatMap((store) => [...store.rows.values()] as Record<string, unknown>[]),
  };
}
