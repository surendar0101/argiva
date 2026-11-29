import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goTo } from './navigate';
import { GoogleButton, SignInForm } from './sign-in-form';

vi.mock('./navigate', () => ({ goTo: vi.fn() }));

const fetchMock = vi.fn<typeof fetch>();
const reply = (status: number, body: unknown = {}) => Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function submit(email = 'asha@example.test', password = 'a long password') {
  const user = userEvent.setup();
  if (email) await user.type(screen.getByLabelText('Email'), email);
  if (password) await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('SignInForm', () => {
  it('signs in through the sign-in address only, never asking not to be remembered', async () => {
    fetchMock.mockReturnValue(reply(200));
    render(<SignInForm />);
    await submit();
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/admin'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/auth/sign-in/email');
    expect(init!.method).toBe('POST');
    expect(JSON.parse(init!.body as string)).toEqual({ email: 'asha@example.test', password: 'a long password' });
  });

  it('would send nothing through the address bar if the page were not ready', () => {
    render(<SignInForm />);
    expect(screen.getByRole('button', { name: 'Sign in' }).closest('form')).toHaveAttribute('method', 'post');
  });

  it('asks for a missing email or password, linked to the field, which gets focus', async () => {
    render(<SignInForm />);
    await submit('', '');
    const email = screen.getByLabelText('Email');
    await waitFor(() => expect(email).toHaveFocus());
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription('Enter your email address.');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your email address.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [401, { code: 'INVALID_EMAIL_OR_PASSWORD' }, 'That email or password is not right.'],
    [429, { code: 'ACCOUNT_LOCKED' }, 'Too many wrong passwords. Try again in 15 minutes, or ask the Owner for a new password.'],
    [429, {}, 'Too many tries. Wait a few seconds, then try again.'],
    [500, { code: 'SIGN_IN_UNAVAILABLE' }, 'Sign-in is unavailable right now. Try again shortly.'],
    [400, { code: 'INVALID_EMAIL' }, 'Enter a valid email address.'],
    [403, { message: 'Invalid origin' }, 'Sign-in did not work. Try again shortly.'],
  ])('announces a plain message for %s %j', async (status, body, message) => {
    fetchMock.mockReturnValue(reply(status, body));
    render(<SignInForm />);
    await submit();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(message));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
    expect(goTo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('copes with no connection', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    render(<SignInForm />);
    await submit();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Sign-in did not work. Try again shortly.'));
  });
});

describe('GoogleButton', () => {
  it('starts Google sign-in and comes back to our screen if it is refused', async () => {
    fetchMock.mockReturnValue(reply(200, { url: 'https://accounts.example.test/auth', redirect: true }));
    render(<GoogleButton />);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('https://accounts.example.test/auth'));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/auth/sign-in/social');
    expect(JSON.parse(init!.body as string)).toEqual({
      provider: 'google',
      callbackURL: '/admin',
      errorCallbackURL: '/admin/sign-in?problem=google',
    });
  });

  it('announces a failure to start', async () => {
    fetchMock.mockReturnValue(reply(429));
    render(<GoogleButton />);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Google sign-in did not work.'));
  });
});
