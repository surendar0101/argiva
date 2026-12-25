import { vi } from 'vitest';
import { fakeIndexedDb } from '../../../../test/fake-indexed-db';
import type { FieldAnswer, FieldSave } from '../../../server/admin/product-fields';
import { createSaveEngine, type SaveEngine, type SaveEngineOptions } from './engine';
import { createKeptStore } from './kept-store';

/** A clock that moves only when a test says so. */
export function madeUpClock() {
  let time = 0;
  let next = 0;
  const timers = new Map<number, { due: number; run: () => void }>();
  /** Lets promises and the fake database finish. */
  const settle = async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((done) => setTimeout(done, 0));
  };
  return {
    now: () => time,
    wait: (ms: number, run: () => void) => {
      const id = (next += 1);
      timers.set(id, { due: time + ms, run });
      return () => void timers.delete(id);
    },
    pending: () => timers.size,
    settle,
    async advance(ms: number) {
      const until = time + ms;
      await settle();
      for (;;) {
        const first = [...timers].filter(([, timer]) => timer.due <= until).sort((a, b) => a[1].due - b[1].due)[0];
        if (!first) break;
        timers.delete(first[0]);
        time = first[1].due;
        first[1].run();
        await settle();
      }
      time = until;
    },
  };
}

export function signal<T>(first: T) {
  let value = first;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      value = next;
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    listening: () => listeners.size,
  };
}

type Saved = Extract<FieldAnswer, { status: 'saved' }>;

export const saved = (version = 2, over: Partial<Saved> = {}): Saved => ({
  status: 'saved',
  version,
  savedAt: '2026-12-24T05:12:00.000Z',
  stored: {},
  others: [],
  elsewhere: [],
  ...over,
});

/** A server whose answers the test gives, or which saves everything. As the real one, it says what it keeps. */
export function fakeServer() {
  const requests: FieldSave[] = [];
  const answers: ((answer: FieldAnswer | Error) => void)[] = [];
  let auto: FieldAnswer | Error | null = null;
  const inits: { signal: AbortSignal; keepalive: boolean }[] = [];
  /** The server as it behaves, once `keeps` has given it its values. */
  let kept: { values: Partial<Record<string, unknown>>; version: number; done: Map<string, FieldAnswer> } | null = null;
  const send = vi.fn((request: FieldSave, init?: { signal: AbortSignal; keepalive: boolean }) => {
    requests.push(request);
    if (init) inits.push(init);
    return new Promise<FieldAnswer>((resolve, reject) => {
      if (kept) {
        const before = kept.done.get(request.token);
        const stored = kept.values[request.field] ?? null;
        const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
        const answer: FieldAnswer =
          before ??
          (same(stored, request.value) || same(stored, request.base)
            ? saved((kept.version += 1), { stored: { [request.field]: request.value } })
            : { status: 'conflict', theirs: stored, mine: true, by: 'Asha', at: null });
        if (answer.status === 'saved' && !before) {
          kept.values[request.field] = request.value;
          kept.done.set(request.token, answer);
        }
        const give = (given: FieldAnswer | Error) => (given instanceof Error ? reject(given) : resolve(answer));
        if (auto) give(auto instanceof Error ? auto : answer);
        else answers.push(give);
        return;
      }
      const answer = (given: FieldAnswer | Error) => {
        if (given instanceof Error) reject(given);
        else if (given.status === 'saved') resolve({ ...given, stored: { [request.field]: request.value, ...given.stored } });
        else resolve(given);
      };
      if (auto) answer(auto);
      else answers.push(answer);
    });
  });
  return {
    send,
    requests,
    inits,
    keeps(values: Record<string, unknown>) {
      kept = { values: { ...values }, version: 1, done: new Map() };
      return kept;
    },
    waiting: () => answers.length,
    values: () => requests.map((request) => request.value),
    always(answer: FieldAnswer | Error) {
      auto = answer;
    },
    answer(given: FieldAnswer | Error = saved()) {
      const next = answers.shift();
      if (!next) throw new Error('nothing is waiting for an answer');
      next(given);
    },
  };
}

/** Locks as the browser gives them out: one holder of a name at a time, in the order asked. */
export function fakeLocks() {
  const tails = new Map<string, Promise<unknown>>();
  const held = new Map<string, number>();
  return {
    request(name: string, options: { signal?: AbortSignal; ifAvailable?: boolean }, work: (lock: unknown) => Promise<unknown>) {
      if (options.ifAvailable && held.get(name)) return Promise.resolve().then(() => work(null));
      held.set(name, (held.get(name) ?? 0) + 1);
      const before = tails.get(name) ?? Promise.resolve();
      const mine = before
        .then(() => (options.signal?.aborted ? Promise.reject(new Error('AbortError')) : work({ name })))
        .finally(() => held.set(name, held.get(name)! - 1));
      tails.set(
        name,
        mine.catch(() => undefined),
      );
      return mine;
    },
  };
}

/** One device: its database, its connection, who is signed in, and tabs that open engines on it. */
export function device() {
  const clock = madeUpClock();
  const db = fakeIndexedDb();
  const online = signal(true);
  const identity = signal<string | null>('asha');
  const server = fakeServer();
  const locks = fakeLocks();
  let tokens = 0;

  function engine(over: Partial<SaveEngineOptions> = {}): SaveEngine {
    const person = over.person ?? 'asha';
    return createSaveEngine({
      productId: 'p1',
      person,
      space: 'real',
      version: 1,
      values: { name: 'Ring', description: null, soldAsPair: false },
      send: server.send,
      store: createKeptStore({ factory: db.factory, person }),
      now: clock.now,
      wait: clock.wait,
      token: () => `t${(tokens += 1)}`,
      online,
      identity,
      locks,
      ...over,
    });
  }

  /** An engine on an open page. */
  async function open(over: Partial<SaveEngineOptions> = {}) {
    const made = engine(over);
    const stop = made.start();
    await clock.settle();
    return { engine: made, stop };
  }

  return { clock, db, online, identity, server, locks, engine, open };
}
