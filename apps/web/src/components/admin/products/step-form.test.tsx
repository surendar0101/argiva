import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActionButtons } from './step-form';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/admin' }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a button that acts once', () => {
  it('sends a token where randomUUID is missing, as on a plain network address', async () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) });
    const action = vi.fn().mockResolvedValue({ status: 'saved', message: 'Copied.' });
    render(<ActionButtons buttons={[{ label: 'Copy', action, fields: { id: 'p1' }, once: true }]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect((action.mock.calls[0]![0] as FormData).get('token')).toMatch(/^[0-9a-f-]{36}$/);
  });
});
