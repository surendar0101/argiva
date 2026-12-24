import { describe, expect, it } from 'vitest';
import type { FieldAnswer } from '../../../server/admin/product-fields';
import type { FieldName, SaveEngine } from './engine';
import { createKeptStore, type KeptChange } from './kept-store';
import { statusLine } from './save-status';
import { device, saved } from './test-kit';

const enter = (engine: SaveEngine, field: FieldName, value: unknown) => engine.set(field, value, { now: true });
const AT = '2026-12-24T05:10:00.000Z';

const keepRow = (d: ReturnType<typeof device>, over: Partial<KeptChange> = {}) =>
  createKeptStore({ factory: d.db.factory, person: 'asha' }).put({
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

const mine = (field: FieldName, version: number) => ({ field, by: 'Asha', at: AT, mine: true, version });

describe('the person’s own changes from somewhere else', () => {
  it('hold the action version until the page has read them', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    d.server.answer(saved(3, { wrote: true, elsewhere: [{ what: 'sizes', by: 'Asha', at: AT, mine: true, version: 2 }] }));
    await d.clock.settle();
    expect(engine.page()).toMatchObject({ outOfDate: true, actionVersion: 1 });
    engine.read(3, { name: 'Band' });
    expect(engine.page()).toMatchObject({ outOfDate: false, actionVersion: 3 });
  });

  it('are not this page’s own save whose answer was lost, once it is settled', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'One');
    for (const ms of [1000, 3000, 9000, 0]) {
      d.server.answer(new Error('lost'));
      await d.clock.advance(ms);
    }
    enter(engine, 'description', 'Plain.');
    // The server cannot know that the name, at version 2, was saved by this page.
    d.server.answer(saved(3, { wrote: true, others: [mine('name', 2)] }));
    await d.clock.settle();
    expect(engine.page().outOfDate).toBe(true);
    engine.retry('name');
    d.server.answer(saved(2, { wrote: true }));
    await d.clock.settle();
    expect(engine.page()).toMatchObject({ outOfDate: false, actionVersion: 3, others: [], unsaved: 0 });
  });

  it('are not the kept changes of this page, sent one after another with an old version', async () => {
    const d = device();
    await keepRow(d);
    await keepRow(d, { field: 'description', base: null, value: 'Plain.', token: 'kept-2', order: 2 });
    const { engine } = await d.open();
    d.server.answer(saved(2, { wrote: true }));
    await d.clock.settle();
    d.server.answer(saved(3, { wrote: true, others: [mine('name', 2)] }));
    await d.clock.settle();
    expect(engine.page()).toMatchObject({ outOfDate: false, actionVersion: 3, others: [] });
  });

  it('a save that wrote nothing does not claim the version it was answered with', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    d.server.answer(saved(2));
    await d.clock.settle();
    enter(engine, 'soldAsPair', true);
    d.server.answer(saved(3, { wrote: true, others: [mine('description', 2)] }));
    await d.clock.settle();
    expect(engine.page().outOfDate).toBe(true);
  });
});

describe('a kept text that meets a save already on its way', () => {
  async function onTheWay() {
    const d = device();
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
    await d.clock.advance(3000);
    enter(engine, 'name', 'Typed');
    await d.clock.settle();
    answer();
    await d.clock.settle();
    const reply = async (given: FieldAnswer | Error) => {
      d.server.answer(given);
      await d.clock.settle();
    };
    const stillThere = (state = 'conflict') => {
      expect(engine.field('name')).toMatchObject({ state, value: 'Typed', conflict: { theirs: 'Kept', kept: true } });
      expect(d.db.rows()).toMatchObject([{ value: 'Typed', earlier: 'Kept' }]);
    };
    return { d, engine, reply, stillThere };
  }

  it('keeps both, on the new base, when the save is answered', async () => {
    const { d, engine, reply, stillThere } = await onTheWay();
    await reply(saved(2, { wrote: true }));
    stillThere();
    expect(d.db.rows()).toMatchObject([{ base: 'Typed' }]);
    engine.useTheirs('name');
    await d.clock.settle();
    expect(d.server.requests[1]).toMatchObject({ base: 'Typed', value: 'Kept' });
    await reply(saved(3, { wrote: true }));
    expect(engine.field('name')).toMatchObject({ value: 'Kept', conflict: null });
    expect(engine.page().unsaved).toBe(0);
    expect(d.db.rows()).toEqual([]);
  });

  it('"Keep mine" clears it too', async () => {
    const { d, engine, reply } = await onTheWay();
    await reply(saved(2, { wrote: true }));
    engine.keepMine('name');
    await d.clock.settle();
    await reply(saved(2));
    expect(engine.field('name')).toMatchObject({ value: 'Typed', conflict: null });
    expect(engine.page().unsaved).toBe(0);
    expect(d.db.rows()).toEqual([]);
  });

  it.each<[string, FieldAnswer]>([
    ['signed_out', { status: 'signed_out' }],
    ['refused', { status: 'refused', message: 'No.' }],
    ['a conflict', { status: 'conflict', theirs: 'Ravi’s', mine: false, by: 'Ravi', at: AT }],
  ])('keeps both when the save is answered %s', async (_, given) => {
    const { reply, stillThere } = await onTheWay();
    await reply(given);
    stillThere();
  });

  it('keeps both when the save gets no answer at all', async () => {
    const { d, reply, stillThere } = await onTheWay();
    for (const ms of [1000, 3000, 9000, 0]) {
      if (d.server.waiting()) await reply(new Error('lost'));
      await d.clock.advance(ms);
    }
    stillThere();
  });

  it('keeps both when the product has moved, and either choice is then held', async () => {
    const { d, engine, reply, stillThere } = await onTheWay();
    await reply({ status: 'moved', state: 'archived', by: 'Asha', at: AT });
    stillThere();
    engine.useTheirs('name');
    await d.clock.settle();
    expect(engine.field('name')).toMatchObject({ state: 'failed', value: 'Kept', conflict: null });
    expect(d.db.rows()).toMatchObject([{ value: 'Kept', held: true }]);
  });
});

describe('the version a kept change was typed against', () => {
  it('is what it is sent with, also on the next visit, until the person types again', async () => {
    const d = device();
    await keepRow(d, { seenVersion: 2 });
    const { engine } = await d.open({ version: 7 });
    expect(d.server.requests[0]!.seenVersion).toBe(2);
    d.server.answer({ status: 'signed_out' });
    await d.clock.settle();
    expect(d.db.rows()).toMatchObject([{ seenVersion: 2 }]);
    engine.set('name', 'Typed now');
    engine.signedIn('asha');
    await d.clock.advance(800);
    expect(d.server.requests[1]!.seenVersion).toBe(7);
  });

  it('does not leave the page out of date for what it had already read', async () => {
    const d = device();
    await keepRow(d, { seenVersion: 2 });
    const { engine } = await d.open({ version: 7 });
    d.server.answer(
      saved(8, {
        wrote: true,
        others: [{ field: 'description', by: 'Ravi', at: AT, version: 3 }],
        elsewhere: [{ what: 'sizes', by: 'Ravi', at: AT, version: 4 }],
      }),
    );
    await d.clock.settle();
    expect(engine.page()).toMatchObject({ outOfDate: false, actionVersion: 8 });
  });

  it('is out of date for what is newer than the page, until it is read', async () => {
    const d = device();
    await keepRow(d, { seenVersion: 2 });
    const { engine } = await d.open({ version: 7 });
    d.server.answer(
      saved(9, {
        wrote: true,
        others: [{ field: 'description', by: 'Ravi', at: AT, version: 8 }],
        elsewhere: [{ what: 'sizes', by: 'Ravi', at: AT, version: 3 }],
      }),
    );
    await d.clock.settle();
    expect(engine.page()).toMatchObject({ outOfDate: true, actionVersion: 7 });
    engine.read(9, { name: 'Kept', description: 'Theirs.' });
    expect(engine.page()).toMatchObject({ outOfDate: false, actionVersion: 9 });
  });
});

describe('a sign-in that stays ended', () => {
  async function ended() {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    d.server.answer({ status: 'signed_out' });
    await d.clock.settle();
    return { d, engine };
  }

  it('is still said after coming back to the page, while one save is tried', async () => {
    const { d, engine } = await ended();
    d.identity.set('asha');
    expect(engine.page().signedOut).toBe(true);
    await d.clock.settle();
    expect(d.server.requests).toHaveLength(2);
    d.server.answer({ status: 'signed_out' });
    await d.clock.advance(60_000);
    expect(d.server.requests).toHaveLength(2);
    expect(engine.page().signedOut).toBe(true);
  });

  it('is over once a save is answered', async () => {
    const { d, engine } = await ended();
    enter(engine, 'soldAsPair', true);
    d.identity.set('asha');
    d.server.answer(saved(2, { wrote: true }));
    await d.clock.settle();
    expect(engine.page().signedOut).toBe(false);
    d.server.answer(saved(3, { wrote: true }));
    await d.clock.settle();
    expect(engine.page()).toMatchObject({ unsaved: 0, signedOut: false });
  });

  it('stays said when the try gets no answer', async () => {
    const { d, engine } = await ended();
    d.identity.set('asha');
    d.server.answer(new Error('lost'));
    await d.clock.advance(60_000);
    expect(engine.page().signedOut).toBe(true);
    expect(engine.field('name').state).toBe('queued');
  });

  it('does not turn into "All changes saved" by itself with nothing left to save', async () => {
    const { d, engine } = await ended();
    // Typed back to the start: the save never reached the server, but it may have, so it is tried once.
    d.identity.set('asha');
    d.server.answer({ status: 'signed_out' });
    await d.clock.settle();
    engine.set('name', 'Ring');
    d.identity.set('asha');
    await d.clock.settle();
    expect(engine.page()).toMatchObject({ unsaved: 0, signedOut: true });
    expect(statusLine(engine.page())).toBe('Your sign-in ended.');
    // The next thing typed is the try.
    enter(engine, 'name', 'Again');
    expect(d.server.values().at(-1)).toBe('Again');
    d.server.answer(saved(2, { wrote: true }));
    await d.clock.settle();
    expect(engine.page().signedOut).toBe(false);
  });

  it('is cleared when the page is told who signed in', async () => {
    const { engine } = await ended();
    engine.signedIn('asha');
    expect(engine.page().signedOut).toBe(false);
  });
});

describe('a change this tab cannot keep, as another tab holds the field', () => {
  it('is said, so that the page asks to be kept open', async () => {
    const d = device();
    d.online.set(false);
    const one = await d.open();
    one.engine.set('name', 'First tab');
    await d.clock.settle();
    const two = await d.open();
    two.engine.set('description', 'Kept here.');
    await d.clock.settle();
    expect(two.engine.page().keptOnDevice).toBe(true);
    two.engine.set('name', 'Second tab');
    await d.clock.settle();
    expect(two.engine.page().keptOnDevice).toBe(false);
    expect(statusLine(two.engine.page())).toBe('You are offline. Keep this page open, or your changes will be lost.');
    expect(one.engine.page().keptOnDevice).toBe(true);
  });
});

describe('a save on its way', () => {
  it('is said by the page snapshot until it is answered', async () => {
    const d = device();
    const { engine } = await d.open();
    engine.set('name', 'Ring two');
    expect(engine.page().sending).toBe(false);
    engine.blur('name');
    await d.clock.settle();
    expect(engine.page().sending).toBe(true);
    d.server.answer(saved(2));
    await d.clock.settle();
    expect(engine.page().sending).toBe(false);
  });
});
