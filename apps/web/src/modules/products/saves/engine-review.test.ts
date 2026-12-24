import { describe, expect, it } from 'vitest';
import { LEAVING } from '../../../lib/kept-database';
import type { FieldName, SaveEngine } from './engine';
import { createKeptStore, type KeptChange } from './kept-store';
import { device, saved } from './test-kit';

const enter = (engine: SaveEngine, field: FieldName, value: unknown) => engine.set(field, value, { now: true });
const AT = '2026-12-24T05:10:00.000Z';
type Device = ReturnType<typeof device>;

const row = (over: Partial<KeptChange> = {}): KeptChange => ({
  person: 'asha',
  space: 'real',
  productId: 'p1',
  field: 'name',
  base: 'Ring',
  value: 'Kept',
  token: 'kept-token',
  seenVersion: 1,
  at: 1,
  order: 1,
  ...over,
});
const keepRow = (d: Device, over: Partial<KeptChange> = {}) =>
  createKeptStore({ factory: d.db.factory, person: over.person ?? 'asha' }).put(row(over));

describe('the phone that was offline while the same person saved elsewhere', () => {
  it('asks before it writes over the newer text', async () => {
    const d = device();
    const server = d.server.keeps({ name: 'Ring' });
    d.server.always(saved());
    const { engine } = await d.open();
    d.online.set(false);
    engine.set('name', 'A');
    server.values.name = 'B';
    d.online.set(true);
    await d.clock.advance(60_000);
    expect(server.values.name).toBe('B');
    expect(engine.field('name')).toMatchObject({ state: 'conflict', value: 'A', conflict: { theirs: 'B', mine: true } });
  });

  it('a stopped engine sends nothing new', async () => {
    const d = device();
    const { engine, stop } = await d.open();
    enter(engine, 'name', 'One');
    enter(engine, 'name', 'Two');
    stop();
    d.server.answer(saved(2));
    await d.clock.advance(60_000);
    expect(d.server.values()).toEqual(['One']);
    expect(d.db.rows()).toMatchObject([{ value: 'Two', base: 'One' }]);
  });
});

describe('a change by someone else is never counted as seen over an old value', () => {
  const theirs = (version: number) => saved(version, { others: [{ field: 'careInstructions', by: 'Ravi', at: AT }] });

  it('by an older read after a newer save', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    d.server.answer(saved(5));
    await d.clock.advance(3000);
    engine.read(3, { name: 'Ring' });
    expect(engine.field('name').value).toBe('Band');
  });

  it('by a replayed old answer', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Mine');
    d.server.answer(new Error('lost'));
    await d.clock.settle();
    engine.field('description');
    // Ravi changed the name after that save, and the page has read it.
    engine.read(9, { name: 'Ravi’s', description: 'Read at 9' });
    await d.clock.advance(1000);
    d.server.answer(saved(2, { stored: { name: 'Mine', description: 'Old' } }));
    await d.clock.settle();
    expect(engine.field('name').value).toBe('Ravi’s');
    expect(engine.field('description').value).toBe('Read at 9');
  });

  it('by a read while the person types, and typing back to the old text', async () => {
    const d = device();
    const { engine } = await d.open({ values: { name: 'Ring', careInstructions: 'Old care' } });
    enter(engine, 'name', 'Band');
    d.server.answer(theirs(5));
    await d.clock.settle();
    engine.set('careInstructions', 'Old care, mine');
    engine.read(5, { careInstructions: 'Ravi’s care' });
    expect(engine.page()).toMatchObject({ outOfDate: true, actionVersion: 1 });
    engine.set('careInstructions', 'Old care');
    expect(engine.field('careInstructions').value).toBe('Ravi’s care');
    expect(engine.page()).toMatchObject({ outOfDate: false, actionVersion: 5, unsaved: 0 });
  });

  it('by a read that does not carry the field', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    d.server.answer(theirs(5));
    await d.clock.settle();
    engine.read(5, { name: 'Band' });
    expect(engine.page()).toMatchObject({ outOfDate: true, actionVersion: 1 });
  });
});

describe('before the kept changes have loaded', () => {
  it('nothing can be typed over them', async () => {
    const d = device();
    d.server.always(saved());
    await keepRow(d);
    const engine = d.engine();
    engine.start();
    expect(engine.page().ready).toBe(false);
    expect(engine.field('name').readOnly).toBe(true);
    enter(engine, 'name', 'Typed');
    await d.clock.settle();
    expect(engine.page().ready).toBe(true);
    expect(d.server.values()).toEqual(['Kept']);
  });

  it('a database that never answers holds typing for 3 s only, and a late kept value is shown beside the typed one', async () => {
    const d = device();
    d.server.always(saved());
    await keepRow(d);
    let answer = () => {};
    const late = new Promise<void>((resolve) => (answer = resolve));
    const real = createKeptStore({ factory: d.db.factory, person: 'asha' });
    const slow = {
      ...real,
      list: async (...args: Parameters<typeof real.list>) => {
        const rows = await real.list(...args);
        await late;
        return rows;
      },
    };
    const { engine } = await d.open({ store: slow });
    await d.clock.advance(2999);
    expect(engine.page().ready).toBe(false);
    await d.clock.advance(1);
    expect(engine.page().ready).toBe(true);
    enter(engine, 'name', 'Typed');
    await d.clock.settle();
    answer();
    await d.clock.settle();
    expect(engine.field('name')).toMatchObject({ state: 'conflict', value: 'Typed', conflict: { theirs: 'Kept', kept: true } });
    engine.useTheirs('name');
    await d.clock.settle();
    expect(d.server.values()).toEqual(['Typed', 'Kept']);
    expect(d.server.requests[1]!.base).toBe('Typed');
  });

  it('a tab without the lock says so, and neither sends nor writes over them', async () => {
    const d = device();
    d.online.set(false);
    const one = await d.open();
    one.engine.set('name', 'First tab');
    await d.clock.settle();
    const two = await d.open();
    expect(two.engine.page()).toMatchObject({ otherTab: true, ready: true, unsaved: 0 });
    two.engine.set('name', 'Second tab');
    await d.clock.settle();
    expect(d.db.rows()).toMatchObject([{ value: 'First tab' }]);
  });

  it('shows only this person’s rows, whatever the store gives back', async () => {
    const d = device();
    const real = createKeptStore({ factory: d.db.factory, person: 'asha' });
    const leaky = {
      ...real,
      removeOthers: () => Promise.resolve(),
      list: () => Promise.resolve([row({ person: 'ravi', value: 'Ravi’s' })]),
    };
    const { engine } = await d.open({ store: leaky });
    await d.clock.advance(5000);
    expect(engine.field('name').value).toBe('Ring');
    expect(d.server.requests).toEqual([]);
  });
});

describe('one save at a time, with a limit', () => {
  it('gives up on a request after 20 s and tries the same token again, counting down the tries', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    enter(engine, 'soldAsPair', true);
    await d.clock.advance(19_999);
    expect(d.server.requests).toHaveLength(1);
    expect(d.server.inits[0]!.signal.aborted).toBe(false);
    await d.clock.advance(1);
    expect(d.server.inits[0]!.signal.aborted).toBe(true);
    await d.clock.advance(1000);
    expect(d.server.requests.map((request) => request.token)).toEqual(['t1', 't1']);
    // Three more tries in all, then it stops and the next field has its turn.
    await d.clock.advance(20_000 + 3000);
    await d.clock.advance(20_000 + 9000);
    await d.clock.advance(20_000);
    expect(engine.field('name').state).toBe('failed');
    expect(d.server.values()).toEqual(['Band', 'Band', 'Band', 'Band', true]);
  });

  it('keeps the tries it has used when the person leaves the field', async () => {
    const d = device();
    d.server.always(new Error('down'));
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    await d.clock.advance(4000);
    engine.blur('name');
    await d.clock.advance(9000);
    expect(d.server.requests).toHaveLength(4);
    expect(engine.field('name').state).toBe('failed');
  });

  it('every save is stopped when Sign out is tapped, and goes on if it fails', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    d.identity.set(LEAVING);
    await d.clock.advance(60_000);
    expect(d.server.inits[0]!.signal.aborted).toBe(true);
    expect(d.server.requests).toHaveLength(1);
    expect(engine.page()).toMatchObject({ gone: null, unsaved: 1 });
    expect(d.db.rows()).toHaveLength(1);
    d.identity.set('asha');
    await d.clock.settle();
    expect(d.server.values()).toEqual(['Band', 'Band']);
  });

  it('writes nothing back after sign-out, even before it is told', async () => {
    const d = device();
    let who = 'asha';
    const { engine } = await d.open({ identity: { get: () => who, subscribe: () => () => {} } });
    enter(engine, 'name', 'Band');
    d.db.rows();
    who = '';
    await createKeptStore({ factory: d.db.factory, person: 'asha' }).clear();
    d.server.answer({ status: 'refused', message: 'No.' });
    await d.clock.settle();
    expect(d.db.rows()).toEqual([]);
    expect(engine.page().gone).toBe('signed_out');
  });

  it('drops to gone when the server says the sign-in is someone else’s, and sends who it is for', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    expect(d.server.requests[0]!.person).toBe('asha');
    d.server.answer({ status: 'other_person' });
    await d.clock.settle();
    expect(engine.page()).toMatchObject({ gone: 'other_person', unsaved: 0 });
    expect(engine.field('name').value).toBeNull();
  });

  it('puts failed changes back in the queue when the connection returns, but not held ones', async () => {
    const d = device();
    d.server.always(new Error('down'));
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    await d.clock.advance(13_000);
    d.server.always({ status: 'refused', message: 'No.' });
    enter(engine, 'description', 'Refused');
    await d.clock.settle();
    d.server.always(saved());
    d.online.set(false);
    d.online.set(true);
    await d.clock.settle();
    expect(d.server.values().slice(5)).toEqual(['Band']);
    expect(engine.field('name').state).toBe('saved');
    expect(engine.field('description')).toMatchObject({ state: 'failed', message: 'No.', canRetry: true });
  });
});

describe('around an action such as Publish', () => {
  it('idle() sends what is typed and waits; hold() keeps saves back until released', async () => {
    const d = device();
    const { engine } = await d.open();
    engine.set('name', 'Band');
    let done = false;
    void engine.idle().then(() => (done = true));
    expect(d.server.values()).toEqual(['Band']);
    await d.clock.settle();
    expect(done).toBe(false);
    d.server.answer();
    await d.clock.settle();
    expect(done).toBe(true);

    const release = engine.hold();
    enter(engine, 'name', 'Bands');
    await d.clock.advance(5000);
    expect(d.server.requests).toHaveLength(1);
    release();
    await d.clock.settle();
    expect(d.server.values()).toEqual(['Band', 'Bands']);
  });
});

describe('small points', () => {
  it('keeps a refusal’s reason over a reload, and offers no retry after the product moved', async () => {
    const d = device();
    const first = await d.open();
    enter(first.engine, 'name', '');
    d.server.answer({ status: 'refused', message: 'A live product needs a name' });
    await d.clock.settle();
    first.stop();
    await d.clock.settle();
    const { engine } = await d.open();
    expect(engine.field('name')).toMatchObject({ message: 'A live product needs a name', canRetry: true });
    enter(engine, 'description', 'x');
    d.server.answer({ status: 'moved', state: 'archived', by: null, at: null });
    await d.clock.settle();
    expect(engine.field('name').canRetry).toBe(false);
    expect(engine.field('description').canRetry).toBe(false);
  });

  it('sends in the order made, even when the device clock goes back', async () => {
    const d = device();
    d.online.set(false);
    let time = 1000;
    const { engine } = await d.open({ now: () => (time -= 100) });
    engine.set('name', 'first');
    engine.set('description', 'second');
    d.server.always(saved());
    d.online.set(true);
    await d.clock.settle();
    expect(d.server.values()).toEqual(['first', 'second']);
  });

  it('keeps the product’s name with each change', async () => {
    const d = device();
    d.online.set(false);
    const { engine } = await d.open({ productName: 'Kada' });
    engine.set('name', 'Band');
    await d.clock.settle();
    expect(d.db.rows()).toMatchObject([{ productName: 'Kada' }]);
  });
});

describe('what the field shows afterwards', () => {
  it('says it is waiting, not saving, when the connection goes between tries', async () => {
    const d = device();
    d.server.always(new Error('down'));
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    await d.clock.settle();
    d.online.set(false);
    await d.clock.advance(1000);
    expect(engine.field('name').state).toBe('queued');
    expect(engine.page().saving).toBeNull();
  });

  it('keeps the saved text when the answer does not list it', async () => {
    const d = device();
    const { engine } = await d.open({ send: () => Promise.resolve(saved(2)) });
    engine.set('name', 'Band');
    engine.blur('name');
    await d.clock.settle();
    expect(engine.field('name')).toMatchObject({ value: 'Band', state: 'saved' });
  });
});

describe('idle', () => {
  it('does not resolve while a save started by the last one is still on its way', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    let done = false;
    void engine.idle().then(() => (done = true));
    const stop = engine.subscribe(() => {
      if (engine.field('name').state === 'saved') enter(engine, 'description', 'next');
    });
    d.server.answer();
    await d.clock.settle();
    expect(d.server.waiting()).toBe(1);
    expect(done).toBe(false);
    d.server.answer();
    await d.clock.settle();
    expect(done).toBe(true);
    stop();
  });
});

describe('against a server that compares and remembers, as the real one does', () => {
  it('settles a save whose answer was lost, then sends the newer text without a clash', async () => {
    const d = device();
    const server = d.server.keeps({ name: 'Ring' });
    d.server.always(new Error('lost'));
    const { engine } = await d.open();
    enter(engine, 'name', 'One');
    await d.clock.settle();
    expect(server.values.name).toBe('One');
    d.server.always(saved());
    enter(engine, 'name', 'Two');
    await d.clock.advance(1000);
    expect(server.values.name).toBe('Two');
    expect(d.server.requests.map((request) => request.value)).toEqual(['One', 'One', 'Two']);
    expect(engine.field('name')).toMatchObject({ conflict: null, value: 'Two' });
  });
});

describe('a change History cannot name', () => {
  it('keeps the action version and marks the page out of date', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    d.server.answer(saved(5, { unexplained: true }));
    await d.clock.settle();
    expect(engine.page()).toMatchObject({ outOfDate: true, actionVersion: 1 });
    engine.read(5, { name: 'Band' });
    expect(engine.page()).toMatchObject({ outOfDate: false, actionVersion: 5 });
  });
});

describe('a change kept at a newer version than this page has loaded', () => {
  const sent = { value: 'Kept', base: 'Ring', token: 'kept-token', seenVersion: 9 };

  it.each([
    ['never sent', { seenVersion: 9 }],
    ['sent before', { seenVersion: 9, sent }],
  ])('%s: holds the action version until the page has loaded', async (_, over) => {
    const d = device();
    await keepRow(d, over);
    const { engine } = await d.open({ version: 5 });
    d.server.answer(saved(10));
    await d.clock.settle();
    expect(engine.page()).toMatchObject({ outOfDate: true, actionVersion: 5 });
    engine.read(10, { name: 'Kept' });
    expect(engine.page()).toMatchObject({ outOfDate: false, actionVersion: 10 });
  });

  it('asks for what changed since the version this page has, also for the second change', async () => {
    const d = device();
    await keepRow(d, { seenVersion: 9 });
    await keepRow(d, { field: 'description', base: null, value: 'Text', token: 'second', seenVersion: 9, order: 2 });
    await d.open({ version: 5 });
    d.server.answer(saved(10));
    await d.clock.settle();
    expect(d.server.requests.map((request) => request.seenVersion)).toEqual([5, 5]);
  });

  it('leaves one typed at an older version as it was', async () => {
    const d = device();
    await keepRow(d, { seenVersion: 3 });
    const { engine } = await d.open({ version: 5 });
    expect(d.server.requests.map((request) => request.seenVersion)).toEqual([3]);
    d.server.answer({ status: 'moved', state: 'published', by: 'Ravi', at: AT });
    await d.clock.settle();
    expect(engine.page().moved).toMatchObject({ state: 'published' });
  });
});
