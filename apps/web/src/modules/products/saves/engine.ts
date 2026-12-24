import { canonical } from '@argiva/domain';
import type { Elsewhere, Moved, OtherChange, SaveAnswer, SaveRequest } from './answer';
import type { KeptStore } from './kept-store';

/**
 * Saving a product's fields by themselves, one product at a time. No React and no browser: everything
 * it needs is given to it. What it must hold to:
 * - one save in flight per field; newer typing replaces the waiting one, with a new token;
 * - a save that got no answer may be stored, so it is sent again, as it was, before anything newer;
 * - what was typed is never dropped, except when the person is no longer the one signed in;
 * - changes that waited (offline, signed out, an earlier visit) go one at a time, oldest first.
 */

export const TYPING_PAUSE_MS = 800;
const RETRY_MS = [1000, 3000, 9000];
const SAVING_AFTER_MS = 400;
const SLOW_AFTER_MS = 8000;
const TICK_MS = 2000;

export interface Signal<T> {
  get(): T;
  subscribe(listener: () => void): () => void;
}

/** The part of the browser's Web Locks that is used. */
export interface Locks {
  request(name: string, options: { signal: AbortSignal }, work: () => Promise<unknown>): Promise<unknown>;
}

export interface SaveEngineOptions {
  productId: string;
  person: string;
  space: 'real' | 'practice';
  /** The product's version and field values from the page read. */
  version: number;
  values: Record<string, unknown>;
  send: (request: SaveRequest) => Promise<SaveAnswer>;
  store: KeptStore;
  now: () => number;
  /** Runs `run` after `ms`; the result cancels it. */
  wait: (ms: number, run: () => void) => () => void;
  token: () => string;
  online: Signal<boolean>;
  /** Who is signed in on this device: null when not known, empty after signing out. */
  identity: Signal<string | null>;
  locks?: Locks | undefined;
}

export type FieldState = 'idle' | 'editing' | 'saving' | 'slow' | 'saved' | 'failed' | 'conflict' | 'queued';

export interface Conflict {
  theirs: unknown;
  by: string | null;
  at: string | null;
}

export interface FieldSnapshot {
  value: unknown;
  state: FieldState;
  /** Why it was refused. */
  message: string | null;
  conflict: Conflict | null;
  savedAt: string | null;
}

export interface PageSnapshot {
  /** Changes not on the server yet, and those of them that need the person. */
  unsaved: number;
  notSaved: number;
  saving: 'saving' | 'slow' | null;
  offline: boolean;
  signedOut: boolean;
  moved: Moved | null;
  /** Someone else signed in, or this person signed out: nothing more happens on this page. */
  gone: boolean;
  keptOnDevice: boolean;
  savedAt: string | null;
  /** For everything that is not a field save: sizes, charges, publish, archive. */
  actionVersion: number;
  /** Someone else changed the product, and the page has not loaded it yet. */
  outOfDate: boolean;
  others: OtherChange[];
  elsewhere: Elsewhere[];
}

export interface SaveEngine {
  /** Restores, listens and sends; returns how to stop. Can be started again. */
  start: () => () => void;
  subscribe: (listener: () => void) => () => void;
  field: (name: string) => FieldSnapshot;
  page: () => PageSnapshot;
  /** `now` for choices and ticks; text waits for a pause in the typing. */
  set: (name: string, value: unknown, options?: { now?: boolean }) => void;
  blur: (name: string) => void;
  flush: () => void;
  /** One failed field, or all of them. */
  retry: (name?: string) => void;
  keepMine: (name: string) => void;
  useTheirs: (name: string) => void;
  /** After an action of the person's own (publish, a table save), with the version it gave. */
  seen: (version: number) => void;
  /** The page has loaded this version, with these values. */
  read: (version: number, values: Record<string, unknown>) => void;
  signedIn: (person: string) => void;
}

interface Field {
  name: string;
  /** What the server keeps, as far as this page knows. */
  base: unknown;
  value: unknown;
  change: { value: unknown; token: string; at: number; held: boolean } | null;
  /** Sent, with no answer yet. */
  sent: { value: unknown; base: unknown; token: string } | null;
  busy: boolean;
  status: 'queued' | 'failed' | 'conflict' | null;
  message: string | null;
  conflict: Conflict | null;
  savedAt: string | null;
  justSaved: boolean;
  visible: 'saving' | 'slow' | null;
  /** The person has left the field, so it may show what the server keeps. */
  left: boolean;
  resolvedOwn: boolean;
  debounce: (() => void) | null;
  wake: (() => void) | null;
  slow: (() => void)[];
  tick: (() => void) | null;
  snapshot: FieldSnapshot | null;
}

const equal = (a: unknown, b: unknown) => a === b || canonical(a) === canonical(b);
const unchanged = <T extends object>(a: T, b: T) => (Object.keys(a) as (keyof T)[]).every((key) => Object.is(a[key], b[key]));
/** The latest of each. */
const latest = <T>(list: T[], added: T[], keyOf: (item: T) => string) => [
  ...new Map([...list, ...added].map((item) => [keyOf(item), item])).values(),
];

export function createSaveEngine(options: SaveEngineOptions): SaveEngine {
  const { productId, person, space, store, online, identity } = options;
  const fields = new Map<string, Field>();
  const values = { ...options.values };
  const listeners = new Set<() => void>();
  let seenVersion = options.version;
  let actionVersion = options.version;
  let valuesVersion = options.version;
  /** The newest version that held a change by someone else that the page has not loaded; 0 if none. */
  let staleAt = 0;
  let others: OtherChange[] = [];
  let elsewhere: Elsewhere[] = [];
  let savedAt: string | null = null;
  let moved: Moved | null = null;
  let signedOut = false;
  let gone = false;
  let stopped = false;
  let draining = false;
  /** Changes at every start and stop, so that work from before can tell. */
  let generation = 0;
  let pageSnapshot: PageSnapshot | null = null;

  const emit = () => {
    for (const listener of [...listeners]) listener();
  };

  function get(name: string): Field {
    let field = fields.get(name);
    if (!field) {
      const base = values[name] ?? null;
      field = {
        name, base, value: base, change: null, sent: null, busy: false, status: null, message: null, conflict: null,
        savedAt: null, justSaved: false, visible: null, left: false, resolvedOwn: false, debounce: null, wake: null,
        slow: [], tick: null, snapshot: null,
      };
      fields.set(name, field);
    }
    return field;
  }

  function persist(field: Field) {
    const { change, sent } = field;
    if (!change || gone) return;
    void store.put({
      person, space, productId, field: field.name, base: field.base, value: change.value, token: change.token,
      seenVersion, at: change.at,
      ...(change.held ? { held: true } : {}),
      ...(sent ? { sent } : {}),
    });
  }

  /** The change is saved or given up. */
  function drop(field: Field) {
    if (field.change) void store.remove(space, productId, field.name, field.change.token);
    field.change = null;
    field.status = null;
    field.message = null;
  }

  function stopDebounce(field: Field) {
    field.debounce?.();
    field.debounce = null;
  }

  function stopSlow(field: Field) {
    for (const cancel of field.slow) cancel();
    field.slow = [];
    field.visible = null;
  }

  function startSlow(field: Field) {
    if (stopped || field.slow.length) return;
    const show = (visible: 'saving' | 'slow') => () => {
      field.visible = visible;
      emit();
    };
    field.slow = [options.wait(SAVING_AFTER_MS, show('saving')), options.wait(SLOW_AFTER_MS, show('slow'))];
  }

  function tick(field: Field) {
    field.tick?.();
    if (stopped) return;
    field.justSaved = true;
    field.tick = options.wait(TICK_MS, () => {
      field.justSaved = false;
      emit();
    });
  }

  const pause = (field: Field, ms: number) =>
    new Promise<void>((resolve) => {
      const done = () => {
        field.wake = null;
        resolve();
      };
      const cancel = options.wait(ms, done);
      field.wake = () => {
        cancel();
        done();
      };
    });

  function goGone() {
    gone = true;
    signedOut = false;
    moved = null;
    for (const field of fields.values()) {
      stopDebounce(field);
      stopSlow(field);
      field.wake?.();
      Object.assign(field, { change: null, sent: null, status: null, conflict: null, message: null, value: field.base });
    }
    void store.clear();
    emit();
  }

  /** Asked before every send: another tab may have signed someone else in. */
  function samePerson(): boolean {
    if (gone) return false;
    const who = identity.get();
    if (who === null || who === person) return true;
    goGone();
    return false;
  }

  function onSaved(field: Field, sent: NonNullable<Field['sent']>, answer: Extract<SaveAnswer, { status: 'saved' }>) {
    seenVersion = Math.max(seenVersion, answer.version);
    valuesVersion = Math.max(valuesVersion, answer.version);
    if (answer.others.length || answer.elsewhere.length) {
      // The action version stays: nothing may be saved over a change the person has not seen.
      staleAt = Math.max(staleAt, answer.version);
      others = latest(others, answer.others, (change) => change.field);
      elsewhere = latest(elsewhere, answer.elsewhere, (change) => change.what);
    } else if (!staleAt) {
      actionVersion = Math.max(actionVersion, answer.version);
    }
    for (const [name, stored] of Object.entries(answer.stored)) {
      values[name] = stored;
      const other = fields.get(name);
      if (!other || other === field) continue;
      other.base = stored;
      if (other.change) persist(other);
      else other.value = stored;
    }
    field.base = Object.hasOwn(answer.stored, field.name) ? answer.stored[field.name] : sent.value;
    values[field.name] = field.base;
    field.sent = null;
    field.resolvedOwn = false;
    field.savedAt = savedAt = answer.savedAt;
    const change = field.change;
    if (change && (change.token === sent.token || (!field.debounce && equal(change.value, field.base)))) {
      drop(field);
      if (field.left) field.value = field.base;
      tick(field);
    } else {
      persist(field);
    }
  }

  function hold(state: Moved) {
    moved = state;
    for (const field of fields.values()) {
      if (!field.change) continue;
      stopDebounce(field);
      field.change.held = true;
      field.status = 'failed';
      field.conflict = null;
      persist(field);
    }
  }

  function park() {
    signedOut = true;
    for (const field of fields.values()) {
      if (field.change && field.status === null) {
        stopDebounce(field);
        field.status = 'queued';
      }
    }
  }

  /** Sends until there is nothing more that may be sent for this field. */
  async function attempts(field: Field) {
    let tries = 0;
    let token = '';
    while (field.change && !field.debounce && field.status !== 'conflict' && field.status !== 'failed') {
      if (moved || !samePerson()) return;
      if (signedOut || !online.get()) {
        field.status = 'queued';
        return;
      }
      const before = field.sent;
      const sent = before ?? { value: field.change.value, base: field.base, token: field.change.token };
      if (sent.token !== token) {
        token = sent.token;
        tries = 0;
      }
      field.sent = sent;
      field.status = null;
      persist(field);
      startSlow(field);
      emit();
      let answer: SaveAnswer;
      try {
        answer = await options.send({ productId, field: field.name, base: sent.base, value: sent.value, token: sent.token, seenVersion });
      } catch {
        answer = { status: 'unavailable' };
      }
      // The page may have stopped being this person's while it waited.
      if (gone || !field.change) return;
      if (answer.status === 'saved') {
        onSaved(field, sent, answer);
        emit();
        continue;
      }
      if (answer.status === 'signed_out') {
        // This try did not reach the save; an earlier one may have.
        field.sent = before;
        persist(field);
        park();
        field.status = 'queued';
        return;
      }
      if (answer.status === 'unavailable') {
        if (online.get() && !stopped && tries < RETRY_MS.length) {
          await pause(field, RETRY_MS[tries++]!);
          if (!stopped) continue;
        }
        field.status = online.get() && !stopped ? 'failed' : 'queued';
        return;
      }
      field.sent = null;
      if (answer.status === 'moved') {
        hold({ state: answer.state, by: answer.by, at: answer.at });
        return;
      }
      if (answer.status === 'conflict') {
        field.base = answer.mine ? answer.theirs : field.base;
        if (answer.mine && !field.resolvedOwn) {
          field.resolvedOwn = true;
          continue;
        }
        stopDebounce(field);
        field.status = 'conflict';
        field.conflict = { theirs: answer.theirs, by: answer.by, at: answer.at };
        persist(field);
        return;
      }
      // Refused. Newer typing is another matter, and is sent.
      if (field.change.token !== sent.token) {
        persist(field);
        continue;
      }
      field.change.held = true;
      field.status = 'failed';
      field.message = answer.message;
      persist(field);
      return;
    }
  }

  async function deliver(field: Field) {
    if (field.busy || field.debounce || !field.change) return;
    field.busy = true;
    try {
      await attempts(field);
    } finally {
      field.busy = false;
      stopSlow(field);
      emit();
    }
  }

  async function drain() {
    if (draining) return;
    draining = true;
    try {
      while (!stopped && !gone && !moved && !signedOut && online.get()) {
        const [next] = [...fields.values()]
          .filter((field) => field.status === 'queued' && field.change && !field.busy && !field.debounce)
          .sort((a, b) => a.change!.at - b.change!.at);
        if (!next) break;
        await deliver(next);
      }
    } finally {
      draining = false;
    }
  }

  function resume() {
    if (!samePerson() || !signedOut) return;
    signedOut = false;
    emit();
    void drain();
  }

  async function restore(mine: number) {
    if (!samePerson()) return;
    await store.removeOthers();
    const kept = await store.list(space, productId);
    if (mine !== generation || gone) return;
    for (const change of kept) {
      const field = get(change.field);
      // What has been typed on this page is newer.
      if (change.person !== person || field.change) continue;
      field.base = change.base;
      field.value = change.value;
      field.change = { value: change.value, token: change.token, at: change.at, held: change.held ?? false };
      field.sent = change.sent ?? null;
      field.status = change.held || moved ? 'failed' : 'queued';
    }
    emit();
    void drain();
  }

  function flush() {
    for (const field of fields.values()) {
      if (!field.debounce) continue;
      stopDebounce(field);
      void deliver(field);
    }
  }

  function start() {
    stopped = false;
    const mine = (generation += 1);
    const abort = new AbortController();
    let release = () => {};
    const leave = [
      online.subscribe(() => {
        emit();
        void drain();
      }),
      identity.subscribe(() => {
        if (samePerson()) resume();
      }),
      store.subscribe(emit),
    ];
    // Kept changes are taken up by one tab at a time, so that two do not send the same one. Without
    // locks both send it, and the server does it once for its token.
    if (options.locks) {
      options.locks
        .request(`argiva.saves:${JSON.stringify([person, space, productId])}`, { signal: abort.signal }, () => {
          if (mine !== generation) return Promise.resolve();
          return new Promise<void>((resolve) => {
            release = resolve;
            void restore(mine);
          });
        })
        .catch(() => {
          if (mine === generation) void restore(mine);
        });
    } else {
      void restore(mine);
    }
    void drain();

    return () => {
      flush();
      stopped = true;
      generation += 1;
      for (const field of fields.values()) {
        field.wake?.();
        field.tick?.();
        field.justSaved = false;
        stopSlow(field);
      }
      abort.abort();
      release();
      for (const unsubscribe of leave) unsubscribe();
    };
  }

  function stateOf(field: Field): FieldState {
    if (field.status) return field.status;
    if (field.visible) return field.visible;
    if (field.change) return 'editing';
    return field.justSaved ? 'saved' : 'idle';
  }

  return {
    start,
    flush,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    // Each snapshot is the same object until something in it changes, as React's outside stores need.
    field(name) {
      const field = get(name);
      const next: FieldSnapshot = {
        value: field.value, state: stateOf(field), message: field.message, conflict: field.conflict, savedAt: field.savedAt,
      };
      if (!field.snapshot || !unchanged(next, field.snapshot)) field.snapshot = next;
      return field.snapshot;
    },
    page() {
      const changed = [...fields.values()].filter((field) => field.change);
      const next: PageSnapshot = {
        unsaved: changed.length,
        notSaved: changed.filter((field) => field.status === 'failed' || field.status === 'conflict').length,
        saving: changed.some((field) => field.visible === 'slow') ? 'slow' : changed.some((field) => field.visible) ? 'saving' : null,
        offline: !online.get(),
        signedOut,
        moved,
        gone,
        keptOnDevice: store.working(),
        savedAt,
        actionVersion,
        outOfDate: staleAt > 0,
        others,
        elsewhere,
      };
      if (!pageSnapshot || !unchanged(next, pageSnapshot)) pageSnapshot = next;
      return pageSnapshot;
    },
    set(name, value, { now = false } = {}) {
      if (gone) return;
      const field = get(name);
      field.left = now;
      if (equal(value, field.value)) return;
      field.value = value;
      field.justSaved = false;
      stopDebounce(field);
      // Typed back to what is stored, with nothing on its way: there is nothing to save.
      if (!field.busy && !field.sent && field.status !== 'conflict' && equal(value, field.base)) {
        drop(field);
        emit();
        return;
      }
      field.change = { value, token: options.token(), at: options.now(), held: moved !== null };
      if (field.status !== 'conflict') {
        field.message = null;
        field.status = moved ? 'failed' : signedOut || !online.get() ? 'queued' : null;
      }
      persist(field);
      if (field.status === null) {
        if (now) void deliver(field);
        else {
          field.debounce = options.wait(TYPING_PAUSE_MS, () => {
            field.debounce = null;
            void deliver(field);
          });
        }
      }
      emit();
    },
    blur(name) {
      const field = get(name);
      field.left = true;
      if (field.debounce) {
        stopDebounce(field);
        void deliver(field);
      } else if (!field.change) {
        field.value = field.base;
      }
      emit();
    },
    retry(name) {
      if (gone || moved) return;
      for (const field of name === undefined ? fields.values() : [get(name)]) {
        if (field.status !== 'failed' || !field.change) continue;
        field.change.held = false;
        field.status = null;
        field.message = null;
        persist(field);
        void deliver(field);
      }
      emit();
    },
    keepMine(name) {
      const field = get(name);
      if (!field.conflict) return;
      field.base = field.conflict.theirs;
      field.conflict = null;
      field.status = null;
      field.resolvedOwn = false;
      // A new thing meant, so a new token.
      field.change = { value: field.value, token: options.token(), at: options.now(), held: false };
      persist(field);
      void deliver(field);
      emit();
    },
    useTheirs(name) {
      const field = get(name);
      if (!field.conflict) return;
      field.base = field.value = field.conflict.theirs;
      field.conflict = null;
      drop(field);
      emit();
    },
    seen(version) {
      seenVersion = Math.max(seenVersion, version);
      if (!staleAt) actionVersion = Math.max(actionVersion, version);
      emit();
    },
    read(version, fresh) {
      if (version >= staleAt) {
        staleAt = 0;
        elsewhere = [];
      }
      seenVersion = Math.max(seenVersion, version);
      if (!staleAt) actionVersion = Math.max(actionVersion, version);
      if (version >= valuesVersion) {
        valuesVersion = version;
        for (const [name, value] of Object.entries(fresh)) {
          values[name] = value;
          const field = fields.get(name);
          if (!field || field.change || equal(value, field.base)) continue;
          field.base = field.value = value;
        }
      }
      emit();
    },
    signedIn(who) {
      if (who !== person) goGone();
      else resume();
    },
  };
}
