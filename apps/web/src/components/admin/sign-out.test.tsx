import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeIndexedDb } from '../../../test/fake-indexed-db';
import { signOutAction } from '../../app/admin/actions';
import { currentPerson, KEPT_REMOVED_EVENT, LEAVING, noteLeaving, noteSignedIn, openKeptDatabase, removeKept, runKept } from '../../lib/kept-database';
import { countsUnsaved } from '../../lib/unsaved-changes';
import { AdminFrame } from './frame/admin-frame';
import { clearPractice } from './playground/clear-practice';
import { ClearPracticeOnLoad } from './playground/clear-on-sign-in';
import { SignOutButton } from './sign-out-button';

vi.mock('../../app/admin/actions', () => ({ signOutAction: vi.fn() }));
const route = vi.hoisted(() => ({ pathname: '/admin' }));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname, useRouter: () => ({ refresh: vi.fn() }), redirect: vi.fn() }));

let fake: ReturnType<typeof fakeIndexedDb>;
beforeEach(() => {
  fake = fakeIndexedDb();
  vi.stubGlobal('indexedDB', fake.factory);
  window.localStorage.clear();
  vi.mocked(signOutAction).mockReset();
  route.pathname = '/admin';
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function keep(...rows: { key: string; [more: string]: unknown }[]) {
  const db = await openKeptDatabase(fake.factory);
  await runKept(db, 'readwrite', (store) => {
    for (const row of rows) store.put({ person: 'asha', space: 'real', productId: 'p1', order: 1, ...row });
    return () => undefined;
  });
}
const keys = () => fake.rows().map((row) => row.key);
const press = () => userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
/** With changes kept, signing out asks first. */
const pressAnyway = async () => {
  await press();
  await userEvent.click(await screen.findByRole('button', { name: 'Sign out anyway' }));
};
const later = () => new Promise((done) => setTimeout(done, 10));

describe('Sign out', () => {
  beforeEach(() => noteSignedIn('asha'));

  it('stops saves when signing out, and clears when the sign-out has happened', async () => {
    await keep({ key: 'a' });
    let finish = () => {};
    vi.mocked(signOutAction).mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    render(<SignOutButton />);
    await pressAnyway();
    expect(currentPerson()).toBe(LEAVING);
    expect(keys()).toEqual(['a']);
    finish();
    await waitFor(() => expect(keys()).toEqual([]));
    expect(currentPerson()).toBe('');
  });

  it('clears when the answer is the move to the sign-in page', async () => {
    await keep({ key: 'a' });
    vi.mocked(signOutAction).mockRejectedValue(Object.assign(new Error('moved'), { digest: 'NEXT_REDIRECT;replace;/admin/sign-in' }));
    render(<SignOutButton />);
    await pressAnyway();
    await waitFor(() => expect(keys()).toEqual([]));
  });

  it('that fails clears nothing, notes the person again and says so', async () => {
    await keep({ key: 'a' });
    vi.mocked(signOutAction).mockRejectedValue(new Error('down'));
    render(<SignOutButton />);
    await pressAnyway();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not sign out. Try again.');
    expect(currentPerson()).toBe('asha');
    expect(keys()).toEqual(['a']);
  });

  it('takes one tap: the button waits, and a sign-out that fails leaves saving on', async () => {
    let fail: (error: Error) => void = () => {};
    vi.mocked(signOutAction).mockReturnValue(new Promise<void>((_, reject) => (fail = reject)));
    render(<SignOutButton />);
    await press();
    const button = screen.getByRole('button', { name: 'Signing out…' });
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(signOutAction).toHaveBeenCalledTimes(1);
    fail(new Error('down'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled());
    expect(currentPerson()).toBe('asha');
  });

  it('that was noted twice and failed twice leaves the person noted', () => {
    const first = noteLeaving();
    const second = noteLeaving();
    first();
    second();
    expect(currentPerson()).toBe('asha');
  });

  it('offline says it needs a connection and clears nothing', async () => {
    await keep({ key: 'a' });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.localStorage.setItem('argiva.practice.v1', 'practice');
    render(<SignOutButton />);
    await press();
    expect(screen.getByRole('alert')).toHaveTextContent('Needs a connection');
    expect(signOutAction).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('argiva.practice.v1')).toBe('practice');
    expect(currentPerson()).toBe('asha');
    expect(keys()).toEqual(['a']);
  });

  it('before the page is ready posts a form, and the sign-in page it leads to clears', async () => {
    const html = renderToString(<SignOutButton />);
    expect(html).toContain('<form');
    await keep({ key: 'a' });
    render(<ClearPracticeOnLoad signedOut />);
    await waitFor(() => expect(keys()).toEqual([]));
    expect(currentPerson()).toBe('');
  });

  it('that was cut off by a full page load is finished by the sign-in page', async () => {
    await keep({ key: 'a' });
    window.localStorage.setItem('argiva.admin.person', `${LEAVING}|1`);
    render(<ClearPracticeOnLoad />);
    await waitFor(() => expect(keys()).toEqual([]));
  });

  it('removes the note if it cannot be written', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    noteSignedIn('ravi');
    expect(window.localStorage.getItem('argiva.admin.person')).toBeNull();
  });
});

describe('price work kept in the tab', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    noteSignedIn('asha');
    for (const key of PRICE_KEYS) window.sessionStorage.setItem(key, 'x');
    window.sessionStorage.setItem('argiva.admin.copied', 'x');
  });
  const PRICE_KEYS = ['argiva.rate-change.real', 'argiva.change-many.real', 'argiva.change-many.practice', 'argiva.admin.picked.asha'];
  const left = () => PRICE_KEYS.filter((key) => window.sessionStorage.getItem(key) !== null);
  /** Practice's own goes whenever practice does, which is in both of these too. */
  const REAL_KEYS = PRICE_KEYS.filter((key) => !key.endsWith('.practice'));

  it('is wiped when the sign-out has happened', async () => {
    vi.mocked(signOutAction).mockResolvedValue(undefined);
    render(<SignOutButton />);
    await press();
    await waitFor(() => expect(left()).toEqual([]));
    expect(window.sessionStorage.getItem('argiva.admin.copied')).toBe('x');
  });

  it('stays when the sign-out fails', async () => {
    vi.mocked(signOutAction).mockRejectedValue(new Error('down'));
    render(<SignOutButton />);
    await press();
    await screen.findByRole('alert');
    expect(left()).toEqual(REAL_KEYS);
  });

  it('is wiped by the sign-in page after a sign-out, the plain form’s too', () => {
    render(<ClearPracticeOnLoad signedOut />);
    expect(left()).toEqual([]);
  });

  it('stays when the session merely ended', () => {
    render(<ClearPracticeOnLoad />);
    expect(left()).toEqual(REAL_KEYS);
  });
});

describe('Sign out with changes not saved', () => {
  beforeEach(() => noteSignedIn('asha'));
  const title = (count: string) => screen.findByRole('dialog', { name: count });
  const button = (name: string) => screen.getByRole('button', { name });
  let uncount = () => {};
  afterEach(() => uncount());

  it('asks first, and Stay changes nothing', async () => {
    await keep({ key: 'a', field: 'name' }, { key: 'b', field: 'code' });
    window.localStorage.setItem('argiva.practice.v1', 'practice');
    render(<SignOutButton />);
    await press();
    expect(await title('2 changes are not saved')).toHaveTextContent('Signing out removes them from this device.');
    const actions = [button('Stay'), button('Sign out anyway')];
    expect(actions[0]!.compareDocumentPosition(actions[1]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await userEvent.click(actions[0]!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(signOutAction).not.toHaveBeenCalled();
    expect(currentPerson()).toBe('asha');
    expect(keys()).toEqual(['a', 'b']);
    expect(window.localStorage.getItem('argiva.practice.v1')).toBe('practice');
  });

  it('counts the open page’s changes too, each once, also where the device keeps nothing', async () => {
    await keep({ key: 'a', field: 'name' });
    uncount = countsUnsaved(() => ['p1/name', 'p2/sizes']);
    render(<SignOutButton />);
    await press();
    expect(await title('2 changes are not saved')).toBeInTheDocument();
    cleanup();
    vi.stubGlobal('indexedDB', undefined);
    uncount();
    uncount = countsUnsaved(() => ['p1/name']);
    render(<SignOutButton />);
    await press();
    expect(await title('1 change is not saved')).toBeInTheDocument();
    await userEvent.click(button('Sign out anyway'));
    expect(signOutAction).toHaveBeenCalledTimes(1);
  });

  it('is one tap when only others’ or practice changes are kept', async () => {
    await keep({ key: 'a', person: 'ravi' }, { key: 'b', space: 'practice' });
    render(<SignOutButton />);
    await press();
    await waitFor(() => expect(signOutAction).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks within a second when the device does not say what it keeps', async () => {
    vi.stubGlobal('indexedDB', { open: () => ({}) });
    render(<SignOutButton />);
    await press();
    const sheet = await screen.findByRole('dialog', { name: 'Changes may not be saved' }, { timeout: 1000 });
    expect(sheet).toHaveTextContent('Signing out removes anything not saved from this device.');
    expect(signOutAction).not.toHaveBeenCalled();
    await userEvent.click(button('Sign out anyway'));
    expect(signOutAction).toHaveBeenCalledTimes(1);
  });

  it('clears nothing when the connection drops while asking', async () => {
    await keep({ key: 'a', field: 'name' });
    window.localStorage.setItem('argiva.practice.v1', 'practice');
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    render(<SignOutButton />);
    await press();
    await title('1 change is not saved');
    online.mockReturnValue(false);
    await userEvent.click(button('Sign out anyway'));
    expect(screen.getByRole('alert')).toHaveTextContent('Needs a connection');
    expect(window.localStorage.getItem('argiva.practice.v1')).toBe('practice');
    expect(currentPerson()).toBe('asha');
    expect(signOutAction).not.toHaveBeenCalled();
    expect(keys()).toEqual(['a']);
  });
});

describe('practice', () => {
  it('takes its kept changes with it', async () => {
    await keep({ key: 'real' }, { key: 'practice', space: 'practice' });
    clearPractice(window.localStorage);
    await waitFor(() => expect(keys()).toEqual(['real']));
  });
});

describe('changes waiting for a product that is not open', () => {
  const viewer = { id: 'asha', name: 'Asha', email: 'asha', role: 'owner' as const };
  const draw = () =>
    render(
      <AdminFrame viewer={viewer}>
        <p>page</p>
      </AdminFrame>,
    );

  it('are named on every signed-in screen, with a link', async () => {
    await keep({ key: 'a', productName: 'Kada' }, { key: 'b', productName: 'Kada' });
    draw();
    expect(await screen.findByRole('link', { name: 'Open Kada' })).toHaveAttribute('href', '/admin/products/p1');
    expect(screen.getByText(/2 changes are waiting\./)).toBeInTheDocument();
  });

  it('are read again when one is removed', async () => {
    await keep({ key: 'a', productName: 'Kada' });
    draw();
    expect(await screen.findByRole('link', { name: 'Open Kada' })).toBeInTheDocument();
    await removeKept(fake.factory, () => true);
    window.dispatchEvent(new Event(KEPT_REMOVED_EVENT));
    await waitFor(() => expect(screen.queryByText(/waiting/)).not.toBeInTheDocument());
  });

  it('are read once more a few seconds later, and no more', async () => {
    await keep({ key: 'a', productName: 'Kada' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      draw();
      expect(await screen.findByRole('link', { name: 'Open Kada' })).toBeInTheDocument();
      // Saved by a page just left, or by another tab, which tells nobody.
      await removeKept(fake.factory, () => true);
      await act(() => vi.advanceTimersByTimeAsync(5000));
      await waitFor(() => expect(screen.queryByText(/waiting/)).not.toBeInTheDocument());
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('are not mentioned on that product’s own page, or when another person’s or practice', async () => {
    route.pathname = '/admin/products/p1';
    await keep({ key: 'a', productName: 'Kada' }, { key: 'b', productId: 'p2', space: 'practice' }, { key: 'c', productId: 'p3', person: 'ravi' });
    draw();
    await later();
    expect(screen.queryByText(/waiting/)).not.toBeInTheDocument();
  });
});
