import { canonical } from '@argiva/domain';
import { LEAVING } from '../../../lib/kept-database';
import type { FieldAnswer, FieldName, FieldSave } from '../../../server/admin/product-fields';
import type { KeptChange, KeptStore } from './kept-store';
import { createVersions } from './versions';

/**
 * Saving a product's fields by themselves, one product at a time. No React and no browser: everything
 * it needs is given to it. What it must hold to:
 * - one save on its way at a time for the whole product; newer typing replaces the waiting one, with
 *   a new token;
 * - a save that got no answer may be stored, so it is sent again, as it was, before anything newer;
 * - what was typed is never dropped, except when the person is no longer the one signed in;
 * - a clash is always the person's to settle: nothing is written over before they choose;
 * - changes go oldest first.
 */

// Types only, so that no server code reaches the browser.
export type { FieldName };
type Saved = Extract<FieldAnswer, { status: 'saved' }>;
export type OtherChange = Saved['others'][number];
export type Elsewhere = Saved['elsewhere'][number];
export type Moved = Omit<Extract<FieldAnswer, { status: 'moved' }>, 'status'>;

export const TYPING_PAUSE_MS = 800;
/** A request with no answer by now is given up, and counts as unanswered. */
export const SEND_LIMIT_MS = 20_000;
/** How long the fields wait for the device's kept changes before they can be typed in. */
export const LOAD_LIMIT_MS = 3000;
const RETRY_MS = [1000, 3000, 9000];
const SAVING_AFTER_MS = 400;
const SLOW_AFTER_MS = 8000;
const TICK_MS = 2000;

export interface Signal<T> {
  get(): T;
  subscribe(listener: () => void): () => void;
}

/** The part of the browser's Web Locks that is used. It takes `signal` or `ifAvailable`, not both. */
export interface Locks {
  request(
    name: string,
    options: { signal?: AbortSignal; ifAvailable?: boolean },
    work: (lock: unknown) => Promise<unknown>,
  ): Promise<unknown>;
}

export interface SaveEngineOptions {
  productId: string;
  person: string;
  space: 'real' | 'practice';
  /** Kept with each change, to name the product while it waits. */
  productName?: string | undefined;
  /** The product's version and field values from the page read. */
  version: number;
  values: Partial<Record<FieldName, unknown>>;
  /** `signal` ends the request; `keepalive` lets it outlive a page that is closing. */
  send: (save: FieldSave, init: { signal: AbortSignal; keepalive: boolean }) => Promise<FieldAnswer>;
  store: KeptStore;
  now: () => number;
  /** Runs `run` after `ms`; the result cancels it. */
  wait: (ms: number, run: () => void) => () => void;
  token: () => string;
  online: Signal<boolean>;
  /** Who is signed in on this device: null when not known, empty after signing out, or `LEAVING`. */
  identity: Signal<string | null>;
  locks?: Locks | undefined;
}

export type FieldState = 'idle' | 'editing' | 'saving' | 'slow' | 'saved' | 'failed' | 'conflict' | 'queued';

export interface Conflict {
  theirs: unknown;
  /** The stored value is the person's own, saved somewhere else. */
  mine: boolean;
  by: string | null;
  at: string | null;
  /** `theirs` was never saved: it is the person's earlier typing, kept on this device. */
  kept?: boolean;
}

export interface FieldSnapshot {
  value: unknown;
  state: FieldState;
  /** Why it was refused. */
  message: string | null;
  conflict: Conflict | null;
  savedAt: string | null;
  /** Failed, and "Try again" can do something. */
  canRetry: boolean;
  /** Until the kept changes have loaded, and once the page is gone. */
  readOnly: boolean;
}

export interface PageSnapshot {
  /** Changes not on the server yet, and those of them that need the person. */
  unsaved: number;
  notSaved: number;
  saving: 'saving' | 'slow' | null;
  /** A request is on its way now, also before "Saving…" is shown. */
  sending: boolean;
  offline: boolean;
  signedOut: boolean;
  moved: Moved | null;
  /** Someone else signed in, or this person signed out: nothing more happens on this page. */
  gone: 'other_person' | 'signed_out' | null;
  /** The kept changes have loaded, or have had their time. */
  ready: boolean;
  /** Another tab holds changes to this product. */
  otherTab: boolean;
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
  field: (name: FieldName) => FieldSnapshot;
  page: () => PageSnapshot;
  /**
   * A field whose control holds text that cannot be read: nothing can be sent or kept, so it counts
   * as a change that is not saved until the control says otherwise.
   */
  unreadable: (name: FieldName, is: boolean) => void;
  /** Each change `page().unsaved` counts, as `product/field`. */
  unsavedIds: () => string[];
  /** The page as the server draws it, for the first drawing in the browser. */
  firstPage: () => PageSnapshot;
  /** `now` for choices and ticks; text waits for a pause in the typing. */
  set: (name: FieldName, value: unknown, options?: { now?: boolean }) => void;
  blur: (name: FieldName) => void;
  /** Sends what is still waiting for a pause. `leaving`: the page may be closing. */
  flush: (leaving?: boolean) => void;
  /** Sends what is typed and resolves when nothing more is on its way. Then look at `page().unsaved`. */
  idle: () => Promise<void>;
  /** Saves wait until the result is called, so that none runs beside an action such as Publish. */
  hold: () => () => void;
  /** One failed field, or all of them. */
  retry: (name?: FieldName) => void;
  keepMine: (name: FieldName) => void;
  useTheirs: (name: FieldName) => void;
  /** After an action of the person's own (publish, a table save), with the version it gave. */
  seen: (version: number) => void;
  /** The page has loaded this version, with these values. */
  read: (version: number, values: Partial<Record<FieldName, unknown>>) => void;
  signedIn: (person: string) => void;
}

interface Field {
  name: FieldName;
  /** What the server keeps, as far as what is typed here builds on it. */
  base: unknown;
  value: unknown;
  /** `seen`: for a kept change, the version it was typed against. */
  change: { value: unknown; token: string; at: number; order: number; held: boolean; seen?: number } | null;
  /** Sent, with no answer yet. */
  sent: NonNullable<KeptChange['sent']> | null;
  sending: boolean;
  /** The device did not keep the change: another tab holds this field. */
  unkept: boolean;
  status: 'queued' | 'failed' | 'conflict' | null;
  message: string | null;
  conflict: Conflict | null;
  savedAt: string | null;
  justSaved: boolean;
  visible: 'saving' | 'slow' | null;
  /** The person has left the field, so it may show what the server keeps. */
  left: boolean;
  /** Typed in on this visit. */
  typed: boolean;
  tries: number;
  triedToken: string;
  debounce: (() => void) | null;
  slow: (() => void)[];
  tick: (() => void) | null;
  snapshot: FieldSnapshot | null;
}

const equal = (a: unknown, b: unknown) => a === b || canonical(a) === canonical(b);
const unchanged = <T extends object>(a: T, b: T) => (Object.keys(a) as (keyof T)[]).every((key) => Object.is(a[key], b[key]));
/** The latest of each; an answer replayed late does not replace a newer one. */
const latest = <T extends { version?: number }>(list: T[], added: T[], keyOf: (item: T) => string) => {
  const found = new Map<string, T>();
  for (const item of [...list, ...added]) {
    if ((found.get(keyOf(item))?.version ?? 0) <= (item.version ?? 0)) found.set(keyOf(item), item);
  }
  return [...found.values()];
};

export function createSaveEngine(options: SaveEngineOptions): SaveEngine {
  const { productId, person, space, store, online, identity } = options;
  const fields = new Map<FieldName, Field>();
  const versions = createVersions(options.version, options.values);
  const listeners = new Set<() => void>();
  /** Tokens made here, which are what a tab without the lock may write over. */
  const own = new Set<string>();
  const waiters: (() => void)[] = [];
  let order = 0;
  let others: OtherChange[] = [];
  let savedAt: string | null = null;
  let moved: Moved | null = null;
  let signedOut = false;
  /** Signed out, and one save may go to find out whether that is still so. */
  let trial = false;
  let gone: PageSnapshot['gone'] = null;
  let ready = false;
  let otherTab = false;
  /** This tab has the lock, or the browser has none. */
  let holder = !options.locks;
  let stopped = false;
  let held = 0;
  let running = false;
  let keepalive = false;
  /** Ends the request on its way, and the pause before the next try. */
  let abort: (() => void) | null = null;
  let wake: (() => void) | null = null;
  /** Changes at every start and stop, so that work from before can tell. */
  let generation = 0;
  let pageSnapshot: PageSnapshot | null = null;
  let firstSnapshot: PageSnapshot | null = null;

  const emit = () => {
    for (const listener of [...listeners]) listener();
  };

  function get(name: FieldName): Field {
    let field = fields.get(name);
    if (!field) {
      const base = gone ? null : versions.value(name);
      field = {
        name, base, value: base, change: null, sent: null, sending: false, unkept: false, status: null, message: null, conflict: null,
        savedAt: null, justSaved: false, visible: null, left: false, typed: false, tries: 0, triedToken: '',
        debounce: null, slow: [], tick: null, snapshot: null,
      };
      fields.set(name, field);
    }
    return field;
  }

  function newChange(value: unknown, at = options.now()) {
    const token = options.token();
    own.add(token);
    return { value, token, at, order: (order += 1), held: moved !== null };
  }

  /** Another person, or nobody, is signed in on this device. */
  const notTheirs = (who: string | null) => who !== null && who !== person && who !== LEAVING;

  function persist(field: Field) {
    const { change, sent, conflict } = field;
    // Asked again here: signing out in another tab may not have been heard yet.
    if (!change || gone || notTheirs(identity.get())) return;
    const kept: KeptChange = {
      person, space, productId, field: field.name, base: field.base, value: change.value, token: change.token,
      seenVersion: change.seen ?? versions.seen(), at: change.at, order: change.order,
      ...(options.productName ? { productName: options.productName } : {}),
      ...(change.held ? { held: true } : {}),
      ...(field.message ? { message: field.message } : {}),
      ...(conflict?.kept ? { earlier: conflict.theirs } : {}),
      ...(sent ? { sent } : {}),
    };
    void store.put(kept, holder ? undefined : (token) => own.has(token)).then((written) => {
      if (field.unkept === !written) return;
      field.unkept = !written;
      emit();
    });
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

  /** The change is saved or given up. */
  function drop(field: Field) {
    if (field.change) void store.remove(space, productId, field.name, field.change.token);
    field.change = null;
    field.status = null;
    field.message = null;
  }

  /** With nothing of the person's left in a field, it holds the newest value the page knows. */
  function takeCurrent(field: Field, show: boolean) {
    const current = versions.value(field.name);
    if (show || !equal(current, field.base)) field.value = current;
    field.base = current;
    versions.shows(field.name);
  }

  function goGone(why: NonNullable<PageSnapshot['gone']>) {
    gone = why;
    signedOut = false;
    moved = null;
    others = [];
    otherTab = false;
    for (const field of fields.values()) {
      stopDebounce(field);
      stopSlow(field);
      Object.assign(field, { change: null, sent: null, status: null, conflict: null, message: null, base: null, value: null });
    }
    abort?.();
    wake?.();
    void store.clear();
    emit();
  }

  /** Asked before every send: another tab may have signed someone else in. */
  function samePerson(): boolean {
    if (gone) return false;
    const who = identity.get();
    if (notTheirs(who)) goGone(who === '' ? 'signed_out' : 'other_person');
    return !gone && who !== LEAVING;
  }

  /** `ahead`: the change was kept at a version this page has not reached. */
  function onSaved(field: Field, sent: NonNullable<Field['sent']>, answer: Saved, ahead: boolean) {
    // The server lists only what changed after the version sent. Past what this page has, its lists
    // leave out changes never shown here, so the page must load before it counts as up to date.
    const unlisted = ahead || (sent.seenVersion ?? 0) > versions.reported();
    versions.answered(answer.version, answer.others, answer.elsewhere, unlisted || answer.unexplained || answer.reload, answer.wrote);
    others = latest(others, answer.others, (change) => change.field).filter((change) => !versions.isOwn(change));
    // The field sent is always among them, whatever the answer lists.
    const all = { [field.name]: sent.value, ...answer.stored };
    for (const [name, stored] of Object.entries(all) as [FieldName, unknown][]) {
      // A replayed or late answer says nothing about a field the page has read since.
      if (!versions.offer(name, answer.version, stored)) continue;
      const other = fields.get(name);
      if (other === field) continue;
      if (!other) versions.shows(name);
      else if (!other.change) takeCurrent(other, false);
      else if (other.status !== 'conflict') {
        other.base = stored;
        persist(other);
      }
    }
    const stored = all[field.name];
    field.base = stored;
    field.sent = null;
    field.savedAt = savedAt = answer.savedAt;
    const change = field.change!;
    if (field.conflict?.kept) {
      // A kept text met this save on its way: the person still has to choose.
      persist(field);
    } else if (change.token === sent.token || (!field.debounce && equal(change.value, stored))) {
      drop(field);
      // The text stays as typed (trimmed or not) until the person leaves it, unless it is out of date.
      takeCurrent(field, field.left);
      tick(field);
    } else {
      persist(field);
    }
  }

  function holdAll(state: Moved) {
    moved = state;
    for (const field of fields.values()) {
      if (!field.change) continue;
      stopDebounce(field);
      field.change.held = true;
      // An earlier kept text is still the person's to choose.
      if (field.conflict?.kept) field.status = 'conflict';
      else {
        field.status = 'failed';
        field.conflict = null;
      }
      persist(field);
    }
  }

  function park() {
    signedOut = true;
    trial = false;
    for (const field of fields.values()) {
      if (field.change && field.status === null) {
        stopDebounce(field);
        field.status = 'queued';
      }
    }
  }

  async function request(field: Field, sent: NonNullable<Field['sent']>): Promise<FieldAnswer> {
    const controller = new AbortController();
    const aborted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener('abort', () => reject(new Error('The save was given up.')));
    });
    abort = () => controller.abort();
    const limit = options.wait(SEND_LIMIT_MS, abort);
    try {
      const input = { person, productId, field: field.name, base: sent.base, value: sent.value, token: sent.token, seenVersion: sent.seenVersion ?? versions.seen() };
      // A sender that takes no notice of the signal is left behind all the same.
      return await Promise.race([options.send(input, { signal: controller.signal, keepalive }), aborted]);
    } catch {
      return { status: 'unavailable' };
    } finally {
      limit();
      abort = null;
    }
  }

  const pause = (ms: number) =>
    new Promise<void>((resolve) => {
      const done = () => {
        wake = null;
        resolve();
      };
      const cancel = options.wait(ms, done);
      wake = () => {
        cancel();
        done();
      };
    });

  /** One try for one field. What is left to do is picked up by `pump`. */
  async function sendOne(field: Field) {
    const before = field.sent;
    const { value, token, seen } = field.change!;
    // Not yet sent, a kept change asks for no less than what changed since what this page has.
    const ahead = seen !== undefined && seen > versions.reported();
    const sent = before ?? {
      value, base: field.base, token,
      ...(seen === undefined ? {} : { seenVersion: Math.min(seen, versions.reported()) }),
    };
    if (sent.token !== field.triedToken) {
      field.triedToken = sent.token;
      field.tries = 0;
    }
    field.sent = sent;
    field.status = null;
    field.sending = true;
    persist(field);
    startSlow(field);
    emit();
    const answer = await request(field, sent);
    field.sending = false;
    // The page may have stopped being this person's while it waited.
    if (gone || !field.change) return;
    const who = identity.get();
    if (notTheirs(who)) return goGone(who === '' ? 'signed_out' : 'other_person');

    if (answer.status !== 'signed_out' && answer.status !== 'unavailable') signedOut = false;
    // A kept text that met this save on its way must not be lost, whatever the answer.
    const met = field.conflict?.kept && answer.status !== 'saved' && answer.status !== 'moved' && answer.status !== 'other_person';
    if (met) {
      if (answer.status === 'signed_out') {
        field.sent = before;
        park();
      } else if (answer.status !== 'unavailable') {
        field.sent = null;
        if (answer.status === 'conflict') versions.learned(field.name, answer.theirs);
      }
      field.status = 'conflict';
      persist(field);
    } else if (answer.status === 'saved') {
      onSaved(field, sent, answer, ahead);
    } else if (answer.status === 'other_person') {
      return goGone('other_person');
    } else if (answer.status === 'signed_out') {
      // This try did not reach the save; an earlier one may have.
      field.sent = before;
      persist(field);
      park();
      field.status = 'queued';
    } else if (answer.status === 'unavailable') {
      if (!online.get() || stopped || signedOut || who === LEAVING) {
        field.status = 'queued';
      } else if (field.tries < RETRY_MS.length) {
        emit();
        await pause(RETRY_MS[field.tries++]!);
        return;
      } else {
        field.status = 'failed';
      }
    } else {
      field.sent = null;
      if (answer.status === 'moved') {
        holdAll({ state: answer.state, by: answer.by, at: answer.at });
      } else if (answer.status === 'conflict') {
        stopDebounce(field);
        versions.learned(field.name, answer.theirs);
        field.status = 'conflict';
        field.conflict = { theirs: answer.theirs, mine: answer.mine, by: answer.by, at: answer.at };
        persist(field);
      } else if (field.change.token !== sent.token) {
        // Refused, but there is newer typing, which is another matter.
        persist(field);
      } else {
        field.change.held = true;
        field.status = 'failed';
        field.message = answer.message;
        persist(field);
      }
    }
    if (!field.change || field.status !== null || field.debounce) stopSlow(field);
    emit();
  }

  const nextDue = () =>
    [...fields.values()]
      .filter((field) => field.change && !field.debounce && (field.status === null || field.status === 'queued'))
      .sort((a, b) => a.change!.order - b.change!.order)[0];

  /** Sends what is due, one save at a time, oldest first. */
  async function pump() {
    if (running) return;
    running = true;
    try {
      while (ready && !stopped && !moved && (!signedOut || trial) && !held && online.get() && samePerson()) {
        const field = nextDue();
        if (!field) break;
        trial = false;
        await sendOne(field);
      }
    } finally {
      running = false;
      const waitingNow = signedOut || !online.get();
      for (const field of fields.values()) {
        // Nothing is on its way, so a field between tries is waiting, not saving.
        if (waitingNow && field.change && field.status === null && !field.debounce) field.status = 'queued';
        if (stopped || field.status !== null || !field.sent) stopSlow(field);
      }
      emit();
      // A listener may have started another send.
      if (!running) for (const resolve of waiters.splice(0)) resolve();
    }
  }

  function resume() {
    if (!samePerson()) return;
    // Coming back to the page does not show that the sign-in is back: one save finds out.
    if (signedOut) trial = true;
    emit();
    void pump();
  }

  const keptSent = (kept: KeptChange) =>
    kept.sent ? { ...kept.sent, seenVersion: kept.sent.seenVersion ?? kept.seenVersion } : null;

  /** An earlier kept value meets what has been typed on this visit: both are shown. */
  function meet(field: Field, kept: KeptChange) {
    if (equal(kept.value, field.value) || field.conflict) return;
    stopDebounce(field);
    field.change ??= newChange(field.value);
    field.sent ??= keptSent(kept);
    field.status = 'conflict';
    field.conflict = { theirs: kept.value, mine: true, by: null, at: new Date(kept.at).toISOString(), kept: true };
    persist(field);
  }

  function takeUp(kept: KeptChange) {
    const field = get(kept.field);
    if (field.change || field.typed) {
      if (!own.has(kept.token)) meet(field, kept);
      return;
    }
    field.base = kept.base;
    field.value = kept.value;
    field.change = {
      value: kept.value, token: kept.token, at: kept.at, order: kept.order, held: kept.held ?? false, seen: kept.seenVersion,
    };
    field.sent = keptSent(kept);
    field.message = kept.message ?? null;
    field.status = kept.held || moved ? 'failed' : 'queued';
    if (kept.earlier !== undefined) {
      field.status = 'conflict';
      field.conflict = { theirs: kept.earlier, mine: true, by: null, at: null, kept: true };
    }
  }

  const mineOnly = (rows: KeptChange[]) =>
    rows.filter((row) => row.person === person && row.space === space && row.productId === productId);

  async function restore(mine: number) {
    if (!samePerson()) return;
    // Both are asked for at once, so that they run before anything typed after the time limit.
    void store.removeOthers();
    const kept = mineOnly(await store.list(space, productId));
    if (mine !== generation || gone) return;
    otherTab = false;
    order = Math.max(order, ...kept.map((row) => row.order));
    for (const row of kept) takeUp(row);
    ready = true;
    emit();
    void pump();
  }

  /** Without the lock the other tab's changes are left alone; only their being there is said. */
  async function peek(mine: number) {
    const kept = mineOnly(await store.list(space, productId));
    if (mine !== generation || gone || holder) return;
    otherTab = kept.some((row) => !own.has(row.token));
    order = Math.max(order, ...kept.map((row) => row.order));
    ready = true;
    emit();
    void pump();
  }

  function flush(leaving = false) {
    keepalive = leaving;
    for (const field of fields.values()) {
      if (!field.debounce) continue;
      stopDebounce(field);
      void pump();
    }
    keepalive = false;
  }

  function start() {
    stopped = false;
    const mine = (generation += 1);
    const waiting = new AbortController();
    let release = () => {};
    const leave = [
      online.subscribe(() => {
        if (online.get()) {
          // Those that ran out of tries get another go.
          for (const field of fields.values()) {
            if (field.status !== 'failed' || !field.change || field.change.held) continue;
            field.status = 'queued';
            field.tries = 0;
          }
        }
        emit();
        void pump();
      }),
      identity.subscribe(() => {
        if (identity.get() === LEAVING) abort?.();
        else resume();
      }),
      store.subscribe(emit),
    ];
    const limit = ready
      ? () => {}
      : options.wait(LOAD_LIMIT_MS, () => {
          ready = true;
          emit();
          void pump();
        });

    // Kept changes are taken up by one tab at a time, so that two do not send the same one. Without
    // locks both send it, and the server does it once for its token.
    const { locks } = options;
    if (locks) {
      const name = `argiva.saves:${JSON.stringify([person, space, productId])}`;
      holder = false;
      const have = () => {
        holder = true;
        return new Promise<void>((resolve) => {
          release = resolve;
          void restore(mine);
        });
      };
      const unlocked = () => {
        if (mine !== generation) return;
        holder = true;
        void restore(mine);
      };
      locks
        .request(name, { ifAvailable: true }, (lock) => {
          if (mine !== generation) return Promise.resolve();
          if (lock) return have();
          void peek(mine);
          locks
            .request(name, { signal: waiting.signal }, () => (mine === generation ? have() : Promise.resolve()))
            .catch(unlocked);
          return Promise.resolve();
        })
        .catch(unlocked);
    } else {
      void restore(mine);
    }
    void pump();

    return () => {
      flush();
      stopped = true;
      generation += 1;
      limit();
      wake?.();
      for (const field of fields.values()) {
        field.tick?.();
        field.justSaved = false;
        stopSlow(field);
      }
      waiting.abort();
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

  /** Fields whose text cannot be read (see `unreadable`). */
  const unread = new Set<FieldName>();
  const unsavedNames = (changed: readonly Field[]) => (gone ? [] : [...new Set([...changed.map((field) => field.name), ...unread])]);

  function pageNow(): PageSnapshot {
    const changed = [...fields.values()].filter((field) => field.change);
    const stuck = changed.filter((field) => field.status === 'failed' || field.status === 'conflict');
    return {
      unsaved: unsavedNames(changed).length,
      notSaved: unsavedNames(stuck).length,
      saving: changed.some((field) => field.visible === 'slow') ? 'slow' : changed.some((field) => field.visible) ? 'saving' : null,
      sending: changed.some((field) => field.sending),
      offline: !online.get(),
      signedOut,
      moved,
      gone,
      ready,
      otherTab,
      // Also false while a change could not be kept, so that the page asks to be kept open.
      keptOnDevice: store.working() && !changed.some((field) => field.unkept) && (gone !== null || unread.size === 0),
      savedAt,
      actionVersion: versions.action(),
      outOfDate: versions.outOfDate(),
      others,
      elsewhere: versions.parts(),
    };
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
        canRetry: field.status === 'failed' && !moved, readOnly: !ready || gone !== null,
      };
      if (!field.snapshot || !unchanged(next, field.snapshot)) field.snapshot = next;
      return field.snapshot;
    },
    page() {
      const next = pageNow();
      if (!pageSnapshot || !unchanged(next, pageSnapshot)) pageSnapshot = next;
      return pageSnapshot;
    },
    unreadable(name, is) {
      if (is === unread.has(name)) return;
      if (is) unread.add(name);
      else unread.delete(name);
      emit();
    },
    unsavedIds: () => unsavedNames([...fields.values()].filter((field) => field.change)).map((name) => `${productId}/${name}`),
    // The server cannot know the connection, so the first drawing does not say.
    firstPage: () => (firstSnapshot ??= { ...pageNow(), offline: false }),
    set(name, value, { now = false } = {}) {
      // Nothing is typed over changes that are still being loaded.
      if (!ready || gone) return;
      const field = get(name);
      field.left = now;
      if (equal(value, field.value)) return;
      field.value = value;
      field.typed = true;
      field.justSaved = false;
      stopDebounce(field);
      // Typed back to what is stored, with nothing on its way: there is nothing to save.
      if (!field.sending && !field.sent && field.status !== 'conflict' && equal(value, field.base)) {
        drop(field);
        takeCurrent(field, false);
        emit();
        return;
      }
      field.change = newChange(value);
      if (field.status !== 'conflict') {
        field.message = null;
        field.status = moved ? 'failed' : (signedOut && !trial) || !online.get() ? 'queued' : null;
      }
      persist(field);
      if (field.status === null) {
        if (now) void pump();
        else {
          field.debounce = options.wait(TYPING_PAUSE_MS, () => {
            field.debounce = null;
            void pump();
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
        void pump();
      } else if (!field.change && ready && !gone) {
        field.value = field.base;
      }
      emit();
    },
    idle() {
      flush();
      return running ? new Promise<void>((resolve) => waiters.push(resolve)) : Promise.resolve();
    },
    hold() {
      held += 1;
      let done = false;
      return () => {
        if (done) return;
        done = true;
        held -= 1;
        void pump();
      };
    },
    retry(name) {
      if (gone || moved) return;
      for (const field of name === undefined ? fields.values() : [get(name)]) {
        if (field.status !== 'failed' || !field.change) continue;
        // Asked for again after a refusal, by someone looking at the page as it is now.
        if (field.change.held) delete field.change.seen;
        field.change.held = false;
        field.status = null;
        field.message = null;
        field.tries = 0;
        persist(field);
      }
      void pump();
      emit();
    },
    keepMine(name) {
      const field = get(name);
      const { conflict } = field;
      if (!conflict) return;
      // An earlier kept value was never saved, so what mine builds on does not change.
      if (!conflict.kept) {
        field.base = conflict.theirs;
        field.sent = null;
      }
      field.conflict = null;
      field.status = moved ? 'failed' : null;
      // A new thing meant, so a new token.
      field.change = newChange(field.value);
      persist(field);
      void pump();
      emit();
    },
    useTheirs(name) {
      const field = get(name);
      const { conflict } = field;
      if (!conflict) return;
      field.value = conflict.theirs;
      field.conflict = null;
      if (conflict.kept) {
        field.status = moved ? 'failed' : null;
        field.change = newChange(field.value);
        persist(field);
        void pump();
      } else {
        field.base = conflict.theirs;
        field.sent = null;
        drop(field);
        takeCurrent(field, false);
      }
      emit();
    },
    seen(version) {
      versions.acted(version);
      emit();
    },
    read(version, fresh) {
      if (gone) return;
      versions.loaded(version);
      for (const [name, value] of Object.entries(fresh) as [FieldName, unknown][]) {
        if (!versions.offer(name, version, value)) continue;
        const field = fields.get(name);
        // A field with typing in it takes the value when the typing is given up.
        if (!field) versions.shows(name);
        else if (!field.change) takeCurrent(field, false);
      }
      others = others.filter((change) => versions.stale(change.field));
      emit();
    },
    signedIn(who) {
      if (gone) return;
      if (who !== person) return goGone('other_person');
      signedOut = false;
      resume();
    },
  };
}
