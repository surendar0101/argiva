import { describe, expect, it } from 'vitest';
import type { FieldAnswer } from '../../../server/admin/product-fields';
import type { FieldName, SaveEngine } from './engine';
import { device, saved } from './test-kit';

/** A choice, or the page typing and leaving the field at once. */
const enter = (engine: SaveEngine, field: FieldName, value: unknown) => engine.set(field, value, { now: true });
const AT = '2026-12-24T05:10:00.000Z';
const conflict = (theirs: unknown, over: Partial<Extract<FieldAnswer, { status: 'conflict' }>> = {}): FieldAnswer => ({
  status: 'conflict',
  theirs,
  mine: false,
  by: 'Ravi',
  at: AT,
  ...over,
});

describe('when a field saves', () => {
  it('saves text 800 ms after typing stops, with the value the person started from', async () => {
    const d = device();
    const { engine } = await d.open();
    engine.set('name', 'Ring, w');
    await d.clock.advance(500);
    engine.set('name', 'Ring, wide');
    expect(engine.field('name')).toMatchObject({ state: 'editing', value: 'Ring, wide' });
    await d.clock.advance(799);
    expect(d.server.requests).toEqual([]);
    await d.clock.advance(1);
    expect(d.server.requests).toEqual([
      { person: 'asha', productId: 'p1', field: 'name', base: 'Ring', value: 'Ring, wide', token: 't2', seenVersion: 1 },
    ]);
  });

  it('saves at once on leaving the field, and choices at once', async () => {
    const d = device();
    const { engine } = await d.open();
    engine.set('name', 'Band');
    engine.blur('name');
    enter(engine, 'soldAsPair', true);
    // One save at a time for the whole product.
    expect(d.server.values()).toEqual(['Band']);
    d.server.answer();
    await d.clock.settle();
    expect(d.server.values()).toEqual(['Band', true]);
    await d.clock.advance(5000);
    expect(d.server.requests).toHaveLength(2);
  });

  it('takes a combined value that is an object', async () => {
    const d = device();
    const { engine } = await d.open({ values: { silver: { purity: '925', finish: 'plain' } } });
    enter(engine, 'silver', { finish: 'plain', purity: '925' });
    expect(d.server.requests).toEqual([]);
    enter(engine, 'silver', { purity: '999', finish: 'oxidised' });
    expect(d.server.requests[0]).toMatchObject({ base: { purity: '925', finish: 'plain' }, value: { purity: '999', finish: 'oxidised' } });
  });

  it('sends nothing when the text is typed back before it was sent', async () => {
    const d = device();
    const { engine } = await d.open();
    engine.set('name', 'Rin');
    engine.set('name', 'Ring');
    await d.clock.advance(5000);
    expect(d.server.requests).toEqual([]);
    expect(engine.field('name').state).toBe('idle');
    expect(d.db.rows()).toEqual([]);
  });

  it('has one save in flight per field, and later typing replaces the waiting one', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'One');
    enter(engine, 'name', 'Two');
    enter(engine, 'name', 'Three');
    expect(d.server.values()).toEqual(['One']);
    d.server.answer(saved(2));
    await d.clock.settle();
    expect(d.server.values()).toEqual(['One', 'Three']);
    expect(d.server.requests[1]).toMatchObject({ base: 'One', token: 't3', seenVersion: 2 });
  });

  it('shows the tick for 2 s and keeps the time', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    d.server.answer();
    await d.clock.settle();
    expect(engine.field('name')).toMatchObject({ state: 'saved', savedAt: '2026-12-24T05:12:00.000Z' });
    await d.clock.advance(2000);
    expect(engine.field('name')).toMatchObject({ state: 'idle', savedAt: '2026-12-24T05:12:00.000Z' });
    expect(d.db.rows()).toEqual([]);
  });

  it('says "saving" after 400 ms and "still saving" after 8 s', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    await d.clock.advance(399);
    expect(engine.field('name').state).toBe('editing');
    expect(engine.page().saving).toBeNull();
    await d.clock.advance(1);
    expect(engine.field('name').state).toBe('saving');
    expect(engine.page().saving).toBe('saving');
    await d.clock.advance(7600);
    expect(engine.field('name').state).toBe('slow');
    expect(engine.page().saving).toBe('slow');
  });
});

describe('what the server keeps', () => {
  it('is the base of the next save, not what was sent', async () => {
    const d = device();
    const { engine } = await d.open();
    engine.set('name', 'band ');
    await d.clock.advance(800);
    d.server.answer(saved(2, { stored: { name: 'Band' } }));
    await d.clock.settle();
    // The field is still being typed in, so it is not changed under the person's hands.
    expect(engine.field('name').value).toBe('band ');
    engine.read(2, { name: 'Band' });
    expect(engine.field('name').value).toBe('band ');
    enter(engine, 'name', 'band wide');
    expect(d.server.requests[1]!.base).toBe('Band');
  });

  it('is shown once the person has left the field', async () => {
    const d = device();
    const { engine } = await d.open();
    engine.set('name', 'band ');
    engine.blur('name');
    d.server.answer(saved(2, { stored: { name: 'Band' } }));
    await d.clock.settle();
    expect(engine.field('name').value).toBe('Band');
  });

  it('updates other fields the save changed, but not what the person is editing', async () => {
    const d = device();
    const { engine } = await d.open({ values: { name: 'Ring', searchTitle: 'Ring', description: null } });
    engine.field('searchTitle');
    engine.set('description', 'Mine');
    enter(engine, 'name', 'Band');
    d.server.answer(saved(2, { stored: { name: 'Band', searchTitle: 'Band', description: 'Theirs' } }));
    await d.clock.settle();
    expect(engine.field('searchTitle').value).toBe('Band');
    expect(engine.field('description').value).toBe('Mine');
    await d.clock.advance(800);
    expect(d.server.requests[1]).toMatchObject({ field: 'description', base: 'Theirs', value: 'Mine' });
  });
});

describe('the two versions', () => {
  const others = [{ field: 'careInstructions' as const, by: 'Ravi', at: AT }];
  const elsewhere = [{ what: 'sizes' as const, by: null, at: AT }];

  async function saveWith(engine: SaveEngine, d: ReturnType<typeof device>, value: string, answer: FieldAnswer) {
    enter(engine, 'name', value);
    d.server.answer(answer);
    await d.clock.settle();
  }

  it('both move when nobody else changed anything', async () => {
    const d = device();
    const { engine } = await d.open();
    await saveWith(engine, d, 'Band', saved(2));
    expect(engine.page()).toMatchObject({ actionVersion: 2, outOfDate: false });
    await saveWith(engine, d, 'Bands', saved(3));
    expect(d.server.requests[1]!.seenVersion).toBe(2);
  });

  it.each([
    ['another field', { others }],
    ['another part', { elsewhere }],
  ])('keeps the action version when someone changed %s, until the page has loaded it', async (_what, change) => {
    const d = device();
    const { engine } = await d.open();
    await saveWith(engine, d, 'Band', saved(5, change));
    expect(engine.page()).toMatchObject({ actionVersion: 1, outOfDate: true, ...change });
    // A later, clean answer does not make the unseen change seen.
    await saveWith(engine, d, 'Bands', saved(6));
    expect(d.server.requests[1]!.seenVersion).toBe(5);
    engine.seen(6);
    expect(engine.page()).toMatchObject({ actionVersion: 1, outOfDate: true });
    engine.read(4, { careInstructions: 'Old.' });
    expect(engine.page()).toMatchObject({ actionVersion: 1, outOfDate: true });
    engine.read(6, { careInstructions: 'Ravi’s care.' });
    expect(engine.field('careInstructions').value).toBe('Ravi’s care.');
    expect(engine.page()).toMatchObject({ actionVersion: 6, outOfDate: false, elsewhere: [], others: [] });
  });

  it('moves both after an action of the person’s own', async () => {
    const d = device();
    const { engine } = await d.open();
    engine.seen(5);
    engine.seen(3);
    expect(engine.page().actionVersion).toBe(5);
    enter(engine, 'name', 'Band');
    expect(d.server.requests[0]!.seenVersion).toBe(5);
  });
});

describe('failure', () => {
  it.each([
    ['the network fails', new Error('offline')],
    ['the server is unavailable', { status: 'unavailable' as const }],
  ])('retries after 1, 3 and 9 s and then keeps the text, when %s', async (_name, answer) => {
    const d = device();
    d.server.always(answer);
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    for (const [wait, sent] of [[1000, 2], [3000, 3], [9000, 4]] as const) {
      await d.clock.advance(wait - 1);
      expect(d.server.requests).toHaveLength(sent - 1);
      await d.clock.advance(1);
      expect(d.server.requests).toHaveLength(sent);
    }
    expect(engine.field('name')).toMatchObject({ state: 'failed', value: 'Band', message: null });
    expect(new Set(d.server.requests.map((request) => request.token)).size).toBe(1);
    expect(engine.page()).toMatchObject({ notSaved: 1, unsaved: 1, saving: null });
    await d.clock.advance(60_000);
    expect(d.server.requests).toHaveLength(4);

    d.server.always(saved());
    engine.retry('name');
    await d.clock.settle();
    expect(d.server.requests[4]).toMatchObject({ token: 't1', value: 'Band' });
    expect(engine.field('name').state).toBe('saved');
  });

  it('shows a refusal, keeps the text and does not try again by itself', async () => {
    const d = device();
    const { engine, stop } = await d.open();
    enter(engine, 'name', '');
    d.server.answer({ status: 'refused', message: 'A live product needs a name' });
    await d.clock.advance(60_000);
    d.online.set(false);
    d.online.set(true);
    await d.clock.settle();
    expect(engine.field('name')).toMatchObject({ state: 'failed', value: '', message: 'A live product needs a name' });
    stop();
    await d.clock.settle();
    const again = await d.open();
    expect(again.engine.field('name')).toMatchObject({ state: 'failed', value: '' });
    expect(d.server.requests).toHaveLength(1);
  });
});

describe('a save that got no answer', () => {
  async function lost() {
    const d = device();
    const page = await d.open();
    enter(page.engine, 'name', 'One');
    d.server.answer(new Error('timeout'));
    await d.clock.settle();
    return { d, ...page };
  }

  it('is settled with its own token before anything newer is sent', async () => {
    const { d, engine } = await lost();
    enter(engine, 'name', 'Two');
    await d.clock.advance(1000);
    expect(d.server.requests[1]).toMatchObject({ token: 't1', value: 'One', base: 'Ring' });
    d.server.answer(saved(2, { stored: { name: 'ONE' } }));
    await d.clock.settle();
    expect(d.server.requests[2]).toMatchObject({ token: 't2', value: 'Two', base: 'ONE' });
  });

  it('is settled first even when the person types the old value back', async () => {
    const { d, engine } = await lost();
    enter(engine, 'name', 'Ring');
    await d.clock.advance(1000);
    d.server.answer();
    await d.clock.settle();
    expect(d.server.requests.slice(1)).toMatchObject([
      { token: 't1', value: 'One' },
      { value: 'Ring', base: 'One' },
    ]);
  });

  it('is settled first after the tries ran out', async () => {
    const d = device();
    d.server.always(new Error('timeout'));
    const { engine } = await d.open();
    enter(engine, 'name', 'One');
    await d.clock.advance(13_000);
    d.server.always(saved());
    enter(engine, 'name', 'Two');
    await d.clock.settle();
    expect(d.server.requests.slice(4)).toMatchObject([
      { token: 't1', value: 'One' },
      { token: 't2', value: 'Two', base: 'One' },
    ]);
  });

  it('is settled first after the page was closed and opened again', async () => {
    const { d, engine, stop } = await lost();
    d.online.set(false);
    enter(engine, 'name', 'Two');
    stop();
    await d.clock.settle();
    d.online.set(true);
    d.server.always(saved());
    await d.open();
    expect(d.server.requests.slice(1)).toMatchObject([
      { token: 't1', value: 'One' },
      { token: 't2', value: 'Two', base: 'One' },
    ]);
    expect(d.db.rows()).toEqual([]);
  });
});

describe('offline', () => {
  it('keeps changes and sends them in the order they were made, one after another', async () => {
    const d = device();
    const { engine } = await d.open();
    d.online.set(false);
    engine.set('description', 'Plain.');
    await d.clock.advance(1);
    engine.set('name', 'Band');
    await d.clock.advance(1);
    enter(engine, 'soldAsPair', true);
    await d.clock.advance(5000);
    expect(d.server.requests).toEqual([]);
    expect(engine.field('name').state).toBe('queued');
    expect(engine.page()).toMatchObject({ offline: true, unsaved: 3, notSaved: 0, keptOnDevice: true });
    expect(d.db.rows()).toHaveLength(3);

    d.online.set(true);
    await d.clock.settle();
    expect(d.server.values()).toEqual(['Plain.']);
    d.server.answer();
    await d.clock.settle();
    expect(d.server.values()).toEqual(['Plain.', 'Band']);
    d.server.answer();
    await d.clock.settle();
    d.server.answer();
    await d.clock.settle();
    expect(d.server.values()).toEqual(['Plain.', 'Band', true]);
    expect(engine.page()).toMatchObject({ offline: false, unsaved: 0 });
    expect(d.db.rows()).toEqual([]);
  });

  it('queues a save that fails because the connection has gone, without counting it as a try', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    d.online.set(false);
    d.server.answer(new Error('gone'));
    await d.clock.advance(60_000);
    expect(engine.field('name').state).toBe('queued');
    d.online.set(true);
    await d.clock.settle();
    expect(d.server.requests.map((request) => request.token)).toEqual(['t1', 't1']);
  });

  it('sends what an earlier visit left behind, with the version it was typed against', async () => {
    const d = device();
    d.online.set(false);
    const first = await d.open();
    first.engine.set('name', 'Band');
    first.stop();
    await d.clock.settle();
    d.online.set(true);
    d.server.always(saved(8));
    const again = await d.open({ version: 7 });
    expect(d.server.requests).toEqual([
      { person: 'asha', productId: 'p1', field: 'name', base: 'Ring', value: 'Band', token: 't1', seenVersion: 1 },
    ]);
    expect(again.engine.field('name').value).toBe('Band');
    expect(d.db.rows()).toEqual([]);
  });
});

describe('what the page reads', () => {
  it('fills the fields with nothing waiting, and never from an older read', async () => {
    const d = device();
    const { engine } = await d.open();
    engine.set('name', 'Mine');
    engine.field('description');
    engine.read(4, { name: 'Theirs', description: 'Theirs too.' });
    expect(engine.field('name').value).toBe('Mine');
    expect(engine.field('description').value).toBe('Theirs too.');
    engine.read(3, { description: 'Old.' });
    expect(engine.field('description').value).toBe('Theirs too.');
  });
});

describe('a conflict', () => {
  async function clash() {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'My name');
    d.server.answer(conflict('Ravi’s name'));
    await d.clock.settle();
    return { d, engine };
  }

  it('keeps both values and sends nothing more', async () => {
    const { d, engine } = await clash();
    expect(engine.field('name')).toMatchObject({
      state: 'conflict',
      value: 'My name',
      conflict: { theirs: 'Ravi’s name', by: 'Ravi', at: AT },
    });
    expect(engine.page()).toMatchObject({ notSaved: 1 });
    engine.set('name', 'My name, again');
    await d.clock.advance(5000);
    expect(d.server.requests).toHaveLength(1);
    expect(d.db.rows()).toMatchObject([{ value: 'My name, again', base: 'Ring' }]);
  });

  it('"Keep mine" saves mine against their value, as a new thing meant', async () => {
    const { d, engine } = await clash();
    engine.keepMine('name');
    expect(d.server.requests[1]).toMatchObject({ base: 'Ravi’s name', value: 'My name' });
    expect(d.server.requests[1]!.token).not.toBe(d.server.requests[0]!.token);
    d.server.answer();
    await d.clock.settle();
    expect(engine.field('name')).toMatchObject({ state: 'saved', conflict: null });
  });

  it('"Use theirs" takes theirs and drops mine', async () => {
    const { d, engine } = await clash();
    engine.useTheirs('name');
    await d.clock.settle();
    expect(engine.field('name')).toMatchObject({ state: 'idle', value: 'Ravi’s name', conflict: null });
    expect(d.db.rows()).toEqual([]);
    expect(d.server.requests).toHaveLength(1);
  });

  it('works when History does not say who', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'My name');
    d.server.answer(conflict('x', { by: null, at: null }));
    await d.clock.settle();
    expect(engine.field('name').conflict).toEqual({ theirs: 'x', mine: false, by: null, at: null });
  });

  it('with the person’s own earlier save waits for them too, and moves nothing', async () => {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'A');
    d.server.answer(conflict('B', { mine: true, at: AT }));
    await d.clock.advance(60_000);
    expect(d.server.requests).toHaveLength(1);
    expect(engine.field('name')).toMatchObject({ state: 'conflict', value: 'A', conflict: { theirs: 'B', mine: true, at: AT } });
    expect(d.db.rows()).toMatchObject([{ value: 'A', base: 'Ring' }]);
  });
});

describe('a product that has moved', () => {
  it('stops saving, keeps the text and tells the page', async () => {
    const d = device();
    const { engine, stop } = await d.open();
    enter(engine, 'name', 'Band');
    d.server.answer({ status: 'moved', state: 'archived', by: 'Asha', at: AT });
    await d.clock.settle();
    enter(engine, 'description', 'Still typing.');
    await d.clock.advance(20_000);
    expect(d.server.requests).toHaveLength(1);
    expect(engine.page()).toMatchObject({ moved: { state: 'archived', by: 'Asha' }, unsaved: 2 });
    expect(engine.field('name')).toMatchObject({ state: 'failed', value: 'Band' });
    stop();
    await d.clock.settle();
    // Kept, and not sent by itself into a product that has changed since.
    await d.open();
    expect(d.server.requests).toHaveLength(1);
  });
});

describe('a sign-in that ended', () => {
  async function ended() {
    const d = device();
    const { engine } = await d.open();
    enter(engine, 'name', 'Band');
    d.server.answer({ status: 'signed_out' });
    await d.clock.settle();
    engine.set('description', 'Plain.');
    await d.clock.advance(5000);
    return { d, engine };
  }

  it('keeps every change, stops sending and says how many', async () => {
    const { d, engine } = await ended();
    expect(d.server.requests).toHaveLength(1);
    expect(engine.page()).toMatchObject({ signedOut: true, unsaved: 2 });
    expect(engine.field('name')).toMatchObject({ state: 'queued', value: 'Band' });
    expect(d.db.rows()).toHaveLength(2);
  });

  it('goes on when the same person signs in again', async () => {
    const { d, engine } = await ended();
    d.server.always(saved());
    // The admin of another tab notes who signed in.
    d.identity.set('asha');
    await d.clock.settle();
    expect(d.server.values()).toEqual(['Band', 'Band', 'Plain.']);
    expect(engine.page()).toMatchObject({ signedOut: false, unsaved: 0 });
  });

  it('also goes on when the page says who signed in', async () => {
    const { d, engine } = await ended();
    d.server.always(saved());
    engine.signedIn('asha');
    await d.clock.settle();
    expect(engine.page().unsaved).toBe(0);
  });

  it.each(['the device', 'the page'])('drops everything when %s says a different person signed in', async (who) => {
    const { d, engine } = await ended();
    d.server.always(saved());
    if (who === 'the page') engine.signedIn('ravi');
    else d.identity.set('ravi');
    await d.clock.advance(60_000);
    engine.set('name', 'typed afterwards');
    engine.retry();
    await d.clock.advance(60_000);
    expect(d.server.requests).toHaveLength(1);
    expect(engine.page()).toMatchObject({ gone: 'other_person', unsaved: 0, notSaved: 0 });
    expect(engine.field('name')).toMatchObject({ value: null, readOnly: true });
    expect(d.db.rows()).toEqual([]);
  });
});

describe('a shared phone', () => {
  const leftByAsha = async () => {
    const d = device();
    d.online.set(false);
    const asha = await d.open();
    asha.engine.set('name', 'Asha’s');
    asha.stop();
    await d.clock.settle();
    d.online.set(true);
    return d;
  };

  it('never shows, sends or counts another person’s kept changes, and removes them', async () => {
    const d = await leftByAsha();
    d.identity.set('ravi');
    const ravi = await d.open({ person: 'ravi' });
    await d.clock.advance(60_000);
    expect(ravi.engine.field('name').value).toBe('Ring');
    expect(ravi.engine.page().unsaved).toBe(0);
    expect(d.server.requests).toEqual([]);
    expect(d.db.rows()).toEqual([]);
  });

  it('does nothing for a page that is no longer the signed-in person’s', async () => {
    const d = await leftByAsha();
    d.identity.set('ravi');
    const stale = await d.open();
    expect(stale.engine.page()).toMatchObject({ gone: 'other_person', unsaved: 0 });
    expect(d.server.requests).toEqual([]);
  });

  it('checks who is signed in before every send, even if it was not told', async () => {
    const d = device();
    let who = 'asha';
    const { engine } = await d.open({ identity: { get: () => who, subscribe: () => () => {} } });
    engine.set('name', 'Band');
    who = 'ravi';
    await d.clock.advance(800);
    expect(d.server.requests).toEqual([]);
    expect(engine.page().gone).toBe('other_person');
  });

  it('forgets everything at sign-out in another tab and writes none of it back', async () => {
    const d = device();
    const { engine } = await d.open();
    engine.set('name', 'Band');
    d.identity.set('');
    await d.clock.advance(5000);
    expect(d.server.requests).toEqual([]);
    expect(d.db.rows()).toEqual([]);
    expect(engine.page().gone).toBe('signed_out');
  });
});

describe('when the device cannot keep changes', () => {
  it.each([{ open: 'error' as const }, { open: 'blocked' as const }, { full: true }, { dropped: true }])(
    'still saves, and says so (%o)',
    async (failure) => {
      const d = device();
      Object.assign(d.db.failures, failure);
      const { engine } = await d.open();
      enter(engine, 'name', 'Band');
      d.server.answer();
      await d.clock.settle();
      expect(engine.field('name').state).toBe('saved');
      expect(engine.page().keptOnDevice).toBe(false);
    },
  );
});

describe('two tabs on one product', () => {
  async function leftOver() {
    const d = device();
    d.online.set(false);
    const first = await d.open();
    first.engine.set('name', 'Band');
    first.stop();
    await d.clock.settle();
    d.online.set(true);
    return d;
  }

  it('gives a kept change to one of them only, and to the other when the first closes', async () => {
    const d = await leftOver();
    const one = await d.open();
    const two = await d.open();
    expect(d.server.requests).toHaveLength(1);
    expect(two.engine.page().unsaved).toBe(0);
    d.server.answer({ status: 'unavailable' });
    await d.clock.settle();
    one.stop();
    await d.clock.settle();
    expect(two.engine.field('name').value).toBe('Band');
    expect(d.server.requests.map((request) => request.token)).toEqual(['t1', 't1']);
  });

  it('relies on the token where the browser has no locks', async () => {
    const d = await leftOver();
    await d.open({ locks: undefined });
    await d.open({ locks: undefined });
    expect(d.server.requests.map((request) => request.token)).toEqual(['t1', 't1']);
  });
});

describe('closing the page', () => {
  it('sends what is waiting at once, and leaves no timer or listener', async () => {
    const d = device();
    const { engine, stop } = await d.open();
    engine.set('name', 'Band');
    stop();
    expect(d.server.values()).toEqual(['Band']);
    await d.clock.settle();
    expect(d.db.rows()).toHaveLength(1);
    // Only the limit on the save that is on its way.
    expect(d.clock.pending()).toBe(1);
    expect(d.online.listening() + d.identity.listening()).toBe(0);
    d.server.answer(new Error('gone'));
    await d.clock.settle();
    expect(d.clock.pending()).toBe(0);
    expect(d.db.rows()).toHaveLength(1);
  });

  it('works when started, stopped and started again', async () => {
    const d = device();
    const engine = d.engine();
    engine.start()();
    engine.start();
    await d.clock.settle();
    engine.set('name', 'Band');
    await d.clock.advance(800);
    d.server.answer();
    await d.clock.settle();
    expect(engine.field('name').state).toBe('saved');
  });

  it('keeps the same snapshot until something changes, and tells listeners', async () => {
    const d = device();
    const { engine } = await d.open();
    const [field, page] = [engine.field('name'), engine.page()];
    expect(engine.field('name')).toBe(field);
    expect(engine.page()).toBe(page);
    let told = 0;
    const leave = engine.subscribe(() => (told += 1));
    engine.set('name', 'Band');
    expect(told).toBeGreaterThan(0);
    expect(engine.field('name')).not.toBe(field);
    leave();
  });
});
