import { afterEach, describe, expect, it } from 'vitest';
import { fakeIndexedDb } from '../../test/fake-indexed-db';
import { clearKeptChanges, currentPerson, noteSignedIn, noteSignedOut, openKeptDatabase, runKept } from './kept-database';

async function put(factory: IDBFactory, ...people: string[]) {
  const db = await openKeptDatabase(factory);
  await runKept(db, 'readwrite', (store) => {
    for (const person of people) store.put({ key: person, person });
    return () => undefined;
  });
}
const people = (fake: ReturnType<typeof fakeIndexedDb>) => fake.rows().map((row) => row.person).sort();
const settle = () => new Promise((done) => setTimeout(done, 10));

afterEach(() => window.localStorage.clear());

describe('the kept changes on a device', () => {
  it('are all removed, or all but one person’s', async () => {
    const fake = fakeIndexedDb();
    await put(fake.factory, 'asha', 'ravi');
    await clearKeptChanges(fake.factory, 'ravi');
    expect(people(fake)).toEqual(['ravi']);
    await clearKeptChanges(fake.factory);
    expect(people(fake)).toEqual([]);
  });

  it('never stops anyone signing out', async () => {
    const fake = fakeIndexedDb();
    fake.failures.open = 'error';
    await expect(clearKeptChanges(fake.factory)).resolves.toBeUndefined();
    await expect(clearKeptChanges(null)).resolves.toBeUndefined();
    expect(() => noteSignedOut(null, null)).not.toThrow();
  });
});

describe('who is signed in on this device', () => {
  it('is unknown until noted, then the person, then nobody after signing out', () => {
    const fake = fakeIndexedDb();
    expect(currentPerson(window.localStorage)).toBeNull();
    noteSignedIn('asha', window.localStorage, fake.factory);
    expect(currentPerson(window.localStorage)).toBe('asha');
    noteSignedOut(window.localStorage, fake.factory);
    expect(currentPerson(window.localStorage)).toBe('');
    expect(currentPerson(null)).toBeNull();
  });

  it('keeps the same person’s changes at a new sign-in and removes everyone else’s', async () => {
    const fake = fakeIndexedDb();
    await put(fake.factory, 'asha', 'ravi');
    noteSignedIn('asha', window.localStorage, fake.factory);
    await settle();
    expect(people(fake)).toEqual(['asha']);
  });

  it('removes even that person’s when they had signed out', async () => {
    const fake = fakeIndexedDb();
    noteSignedOut(window.localStorage, null);
    await put(fake.factory, 'asha');
    noteSignedIn('asha', window.localStorage, fake.factory);
    await settle();
    expect(people(fake)).toEqual([]);
  });
});
