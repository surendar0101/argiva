import { describe, expect, it, vi } from 'vitest';
import { KEPT_REMOVED_EVENT } from '../../../lib/kept-database';
import { fakeIndexedDb } from '../../../../test/fake-indexed-db';
import { createKeptStore, type KeptChange } from './kept-store';

const change = (over: Partial<KeptChange> = {}): KeptChange => ({
  person: 'asha',
  space: 'real',
  productId: 'p1',
  field: 'name',
  base: 'Ring',
  value: 'Ring, wide',
  token: 't1',
  seenVersion: 3,
  at: 100,
  order: 1,
  ...over,
});

describe('the kept store', () => {
  it('tells the other screens of this tab when a change is removed', async () => {
    const window = new EventTarget();
    vi.stubGlobal('window', window);
    let told = 0;
    window.addEventListener(KEPT_REMOVED_EVENT, () => (told += 1));
    const store = createKeptStore({ factory: fakeIndexedDb().factory, person: 'asha' });
    await store.put(change());
    await store.remove('real', 'p1', 'name', 't1');
    vi.unstubAllGlobals();
    expect(told).toBe(1);
  });

  it('gives back what was put, for this person, space and product, oldest first', async () => {
    const store = createKeptStore({ factory: fakeIndexedDb().factory, person: 'asha' });
    await store.put(change({ field: 'description', order: 2 }));
    await store.put(change({ at: 100 }));
    await store.put(change({ space: 'practice' }));
    await store.put(change({ productId: 'p2' }));
    expect((await store.list('real', 'p1')).map((kept) => kept.field)).toEqual(['name', 'description']);
    expect(await store.list('practice', 'p1')).toEqual([change({ space: 'practice' })]);
    expect(store.working()).toBe(true);
  });

  it('keeps one change per field, the last written, whatever the device clock says', async () => {
    const store = createKeptStore({ factory: fakeIndexedDb().factory, person: 'asha' });
    await store.put(change({ value: 'first', token: 't1', at: 200 }));
    await store.put(change({ value: 'second', token: 't2', at: 100 }));
    expect((await store.list('real', 'p1')).map((kept) => kept.value)).toEqual(['second']);
  });

  it('writes over another tab’s change only if told it may', async () => {
    const store = createKeptStore({ factory: fakeIndexedDb().factory, person: 'asha' });
    await store.put(change({ value: 'theirs', token: 'other' }));
    await store.put(change({ value: 'mine', token: 't2' }), (token) => token === 't2');
    expect((await store.list('real', 'p1')).map((kept) => kept.value)).toEqual(['theirs']);
  });

  it('opens a database the browser closed once more', async () => {
    const fake = fakeIndexedDb();
    const store = createKeptStore({ factory: fake.factory, person: 'asha' });
    await store.put(change());
    fake.failures.droppedOnce = true;
    await store.put(change({ value: 'after', token: 't2' }));
    expect((await store.list('real', 'p1')).map((kept) => kept.value)).toEqual(['after']);
    expect(store.working()).toBe(true);
  });

  it('removes a change only when it still has that token', async () => {
    const store = createKeptStore({ factory: fakeIndexedDb().factory, person: 'asha' });
    await store.put(change({ token: 't2' }));
    await store.remove('real', 'p1', 'name', 't1');
    expect(await store.list('real', 'p1')).toHaveLength(1);
    await store.remove('real', 'p1', 'name', 't2');
    expect(await store.list('real', 'p1')).toEqual([]);
  });

  it('never reads, writes or clears another person’s changes', async () => {
    const fake = fakeIndexedDb();
    const ravi = createKeptStore({ factory: fake.factory, person: 'ravi' });
    await ravi.put(change({ person: 'ravi' }));
    const asha = createKeptStore({ factory: fake.factory, person: 'asha' });
    await asha.put(change({ person: 'ravi', field: 'description' }));
    expect(await asha.list('real', 'p1')).toEqual([]);
    await asha.remove('real', 'p1', 'name', 't1');
    await asha.clear();
    expect(fake.rows().map((row) => row.field)).toEqual(['name']);
  });

  it('removes everyone else’s changes when asked', async () => {
    const fake = fakeIndexedDb();
    await createKeptStore({ factory: fake.factory, person: 'ravi' }).put(change({ person: 'ravi' }));
    const asha = createKeptStore({ factory: fake.factory, person: 'asha' });
    await asha.put(change());
    await asha.removeOthers();
    expect(fake.rows().map((row) => row.person)).toEqual(['asha']);
  });

  it.each([
    ['is missing', null, {}],
    ['cannot be opened', fakeIndexedDb(), { open: 'error' as const }],
    ['is blocked', fakeIndexedDb(), { open: 'blocked' as const }],
    ['is full', fakeIndexedDb(), { full: true }],
    ['is dropped midway', fakeIndexedDb(), { dropped: true }],
  ])('answers, and says it is not keeping, when the database %s', async (_name, fake, failures) => {
    if (fake) Object.assign(fake.failures, failures);
    const store = createKeptStore({ factory: fake?.factory ?? null, person: 'asha' });
    // Not said before anything was tried, so the first drawing is the same everywhere.
    expect(store.working()).toBe(true);
    let told = 0;
    store.subscribe(() => (told += 1));
    await expect(store.put(change())).resolves.toBe(true);
    await expect(store.list('real', 'p1')).resolves.toEqual([]);
    expect(store.working()).toBe(false);
    expect(told).toBe(1);
  });
});
