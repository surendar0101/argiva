// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAccessError } from '../../../../server/auth/guard';
import { saveSetupAction } from './setup-actions';

const m = vi.hoisted(() => ({ requireAdmin: vi.fn(), getSession: vi.fn(), getProduct: vi.fn(), updateProduct: vi.fn() }));
vi.mock('../../../../server/auth/guard', async (original) => ({
  ...(await original<typeof import('../../../../server/auth/guard')>()),
  requireAdmin: m.requireAdmin,
}));
vi.mock('../../../../server/auth/auth', () => ({ getAuth: () => ({ api: { getSession: m.getSession } }) }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()), cookies: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../server/admin/product-reads', () => ({ getProduct: m.getProduct }));
vi.mock('../../../../server/admin/products', () => ({ updateProduct: m.updateProduct }));

const input = { person: 'u1', id: 'p1', expectedVersion: 2, tracking: 'piece' as const };

beforeEach(() => {
  vi.resetAllMocks();
  m.requireAdmin.mockResolvedValue({ id: 'u1', role: 'owner' });
  m.getSession.mockResolvedValue({ user: { id: 'u1' } });
});

describe('saveSetupAction, when nothing may be saved', () => {
  const nothingSaved = () => {
    expect(m.getProduct).not.toHaveBeenCalled();
    expect(m.updateProduct).not.toHaveBeenCalled();
  };

  it('answers forbidden', async () => {
    m.requireAdmin.mockRejectedValue(new AdminAccessError('forbidden'));
    expect(await saveSetupAction(input)).toEqual({ status: 'error', reason: 'forbidden', message: 'Your role does not allow this.' });
    nothingSaved();
  });

  it.each(['sign_in', 'change_password', 'enrol_code', 'enter_code'] as const)('answers a %s sign-in without a redirect', async (outcome) => {
    m.requireAdmin.mockRejectedValue(new AdminAccessError(outcome));
    if (outcome === 'sign_in') m.getSession.mockResolvedValue(null);
    expect(await saveSetupAction(input)).toMatchObject({ status: 'error', reason: 'signed_out' });
    nothingSaved();
  });

  it('saves nothing for someone else signed in since the page was opened', async () => {
    expect(await saveSetupAction({ ...input, person: 'u2' })).toMatchObject({ status: 'error', reason: 'other_person' });
    nothingSaved();
  });
});
