import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signOutAction } from './actions';
import { forgetSignOutNoteAction, signOutPlainAction } from './sign-out-action';

const jar = vi.hoisted(() => ({ set: vi.fn(), delete: vi.fn() }));
const config = vi.hoisted(() => ({ baseUrl: 'https://shop.example.test' }));
vi.mock('next/headers', () => ({ cookies: () => Promise.resolve(jar) }));
vi.mock('@argiva/config', () => ({ getConfig: () => config }));
vi.mock('./actions', () => ({ signOutAction: vi.fn() }));
/** As the real one: it moves by throwing. */
const move = (to: string) => Object.assign(new Error(`to ${to}`), { digest: `NEXT_REDIRECT;replace;${to};307;` });
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw move(to);
  },
}));

const note = { httpOnly: true, sameSite: 'lax', secure: true, path: '/admin', maxAge: 60 };

beforeEach(() => {
  vi.mocked(signOutAction).mockReset().mockRejectedValue(move('/admin/sign-in'));
  jar.set.mockClear();
  jar.delete.mockClear();
  config.baseUrl = 'https://shop.example.test';
});

describe('sign out from a page whose script has not loaded', () => {
  it('leaves a short-lived note for the sign-in page and moves there, with nothing in the address', async () => {
    await expect(signOutPlainAction()).rejects.toThrow('to /admin/sign-in');
    await expect(signOutPlainAction()).rejects.not.toThrow('?');
    expect(jar.set).toHaveBeenCalledWith('argiva.admin.signed-out', '1', note);
  });

  it('marks the note secure as the session cookie is', async () => {
    config.baseUrl = 'http://localhost:3000';
    await expect(signOutPlainAction()).rejects.toThrow('to /admin/sign-in');
    expect(jar.set).toHaveBeenCalledWith('argiva.admin.signed-out', '1', { ...note, secure: false });
  });

  it('passes another error on, and leaves no note', async () => {
    vi.mocked(signOutAction).mockRejectedValue(new Error('down'));
    await expect(signOutPlainAction()).rejects.toThrow('down');
    expect(jar.set).not.toHaveBeenCalled();
  });

  it('removes the note once it has been used', async () => {
    await forgetSignOutNoteAction();
    expect(jar.delete).toHaveBeenCalledWith({ name: 'argiva.admin.signed-out', path: '/admin' });
  });
});
