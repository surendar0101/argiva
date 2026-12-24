import { currentPerson, deviceDatabase, PERSON_KEY } from '../../../lib/kept-database';
import { newToken } from '../../../lib/new-token';
import type { SaveEngineOptions } from './engine';
import { createKeptStore } from './kept-store';

/** What the browser gives the engine. Safe to call while the server draws the page. */
export function browserSaves(
  person: string,
): Pick<SaveEngineOptions, 'person' | 'store' | 'now' | 'wait' | 'token' | 'online' | 'identity' | 'locks'> {
  const listen = (names: string[], listener: (event: Event) => void) => {
    for (const name of names) window.addEventListener(name, listener);
    return () => {
      for (const name of names) window.removeEventListener(name, listener);
    };
  };
  return {
    person,
    store: createKeptStore({ factory: deviceDatabase(), person }),
    now: () => Date.now(),
    wait: (ms, run) => {
      const timer = window.setTimeout(run, ms);
      return () => window.clearTimeout(timer);
    },
    token: newToken,
    online: {
      get: () => typeof navigator === 'undefined' || navigator.onLine !== false,
      subscribe: (listener) => listen(['online', 'offline'], listener),
    },
    identity: {
      get: () => currentPerson(),
      // Told of other tabs only, which is where someone else can sign in while this page is open.
      subscribe: (listener) =>
        listen(['storage'], (event) => {
          const { key } = event as StorageEvent;
          if (key === PERSON_KEY || key === null) listener();
        }),
    },
    locks:
      typeof navigator !== 'undefined' && navigator.locks
        ? { request: (name, lockOptions, work) => navigator.locks.request(name, lockOptions, work) }
        : undefined,
  };
}
