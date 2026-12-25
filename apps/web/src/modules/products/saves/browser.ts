import { currentPerson, deviceDatabase, PERSON_EVENT, PERSON_KEY } from '../../../lib/kept-database';
import { newToken } from '../../../lib/new-token';
import type { FieldAnswer } from '../../../server/admin/product-fields';
import type { SaveEngineOptions } from './engine';
import { createKeptStore } from './kept-store';

/**
 * Field saves go by a plain request and not a server action: Next runs actions one after another, so
 * one that hangs would hold up every other, even signing out.
 */
const FIELD_ADDRESS = '/api/admin/products/field';
/** The most a browser lets a request carry past the life of its page. */
const KEEPALIVE_BYTES = 64 * 1024;

const sendField: SaveEngineOptions['send'] = async (request, { signal, keepalive }) => {
  const body = JSON.stringify(request);
  const response = await fetch(FIELD_ADDRESS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    signal,
    keepalive: keepalive && new TextEncoder().encode(body).length < KEEPALIVE_BYTES,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
  });
  if (response.status === 413) return { status: 'refused', message: 'This is too long to save.' };
  if (!response.ok) throw new Error('The save got no answer.');
  return (await response.json()) as FieldAnswer;
};

/** What the browser gives the engine. Safe to call while the server draws the page. */
export function browserSaves(
  person: string,
): Pick<SaveEngineOptions, 'person' | 'send' | 'store' | 'now' | 'wait' | 'token' | 'online' | 'identity' | 'locks'> {
  const listen = (target: () => EventTarget, names: string[], listener: (event: Event) => void) => {
    for (const name of names) target().addEventListener(name, listener);
    return () => {
      for (const name of names) target().removeEventListener(name, listener);
    };
  };
  return {
    person,
    send: sendField,
    store: createKeptStore({ factory: deviceDatabase(), person }),
    now: () => Date.now(),
    wait: (ms, run) => {
      const timer = window.setTimeout(run, ms);
      return () => window.clearTimeout(timer);
    },
    token: newToken,
    online: {
      get: () => typeof navigator === 'undefined' || navigator.onLine !== false,
      subscribe: (listener) => listen(() => window, ['online', 'offline'], listener),
    },
    identity: {
      get: () => currentPerson(),
      // Asked again whenever the page comes back into use, as well as when the note changes.
      subscribe: (listener) => {
        const leave = [
          listen(() => window, ['storage'], (event) => {
            const { key } = event as StorageEvent;
            if (key === PERSON_KEY || key === null) listener();
          }),
          listen(() => window, [PERSON_EVENT, 'pageshow', 'focus'], () => listener()),
          listen(() => document, ['visibilitychange'], () => {
            if (document.visibilityState === 'visible') listener();
          }),
        ];
        return () => leave.forEach((stop) => stop());
      },
    },
    locks:
      typeof navigator !== 'undefined' && navigator.locks
        ? { request: (name, lockOptions, work) => navigator.locks.request(name, lockOptions, work) }
        : undefined,
  };
}
