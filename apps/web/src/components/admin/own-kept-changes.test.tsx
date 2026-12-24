import { cleanup, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeIndexedDb } from '../../../test/fake-indexed-db';
import { currentPerson, openKeptDatabase, runKept } from '../../lib/kept-database';
import { AdminFrame } from './frame/admin-frame';
import { ClearPracticeOnLoad } from './playground/clear-on-sign-in';
import { SignOutButton } from './sign-out-button';

vi.mock('../../app/admin/actions', () => ({ signOutAction: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/admin', useRouter: () => ({ refresh: vi.fn() }) }));

let fake: ReturnType<typeof fakeIndexedDb>;
beforeEach(() => {
  fake = fakeIndexedDb();
  vi.stubGlobal('indexedDB', fake.factory);
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function keep(...people: string[]) {
  const db = await openKeptDatabase(fake.factory);
  await runKept(db, 'readwrite', (store) => {
    for (const person of people) store.put({ key: person, person });
    return () => undefined;
  });
}
const people = () => fake.rows().map((row) => row.person);
const viewer = { id: 'asha', name: 'Asha', email: 'asha', role: 'owner' as const };

describe('kept changes and the sign-in', () => {
  it('a signed-in screen keeps its person’s changes and removes everyone else’s', async () => {
    await keep('asha', 'ravi');
    render(
      <AdminFrame viewer={viewer}>
        <p>page</p>
      </AdminFrame>,
    );
    await waitFor(() => expect(people()).toEqual(['asha']));
    expect(currentPerson(window.localStorage)).toBe('asha');
  });

  it('signing out removes them', async () => {
    await keep('asha');
    const drawn = render(<SignOutButton />);
    await userEvent.click(drawn.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(people()).toEqual([]));
    expect(currentPerson(window.localStorage)).toBe('');
  });

  it('the sign-in page, reached because a session ended, does not', async () => {
    await keep('asha');
    render(<ClearPracticeOnLoad />);
    await new Promise((done) => setTimeout(done, 10));
    expect(people()).toEqual(['asha']);
  });
});
