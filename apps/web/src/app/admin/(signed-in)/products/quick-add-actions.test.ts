// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAccessError } from '../../../../server/auth/guard';
import { careFromLastAction, codeTakenAction, nextCodeAction, quickAddAction } from './quick-add-actions';

const m = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  getSession: vi.fn(),
  revalidatePath: vi.fn(),
  quickAdd: vi.fn(),
  careFromLast: vi.fn(),
  codeTaken: vi.fn(),
  suggestProductCode: vi.fn(),
}));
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
vi.mock('../../../../server/admin/products', () => ({ suggestProductCode: m.suggestProductCode }));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidatePath }));
vi.mock('../../../../server/admin/quick-add', () => ({ quickAdd: m.quickAdd, careFromLast: m.careFromLast, codeTaken: m.codeTaken }));

const viewer = { id: 'u1', name: 'Asha', email: 'asha@example.test', role: 'owner' as const };
const input = {
  person: 'u1',
  token: 't',
  details: { name: 'Toe ring', code: '', categoryId: 'c', tracking: 'count' as const, method: 'piece_rate' as const },
  sizes: [{ sizeValueId: null, quantity: 1 }],
  prices: [{ sizeValueId: null, paise: 100 }],
};

const service = Object.fromEntries(Object.entries(input).filter(([key]) => key !== 'person'));

beforeEach(() => {
  vi.resetAllMocks();
  m.requireAdmin.mockResolvedValue(viewer);
  m.getSession.mockResolvedValue({ user: { id: 'u1' } });
  m.quickAdd.mockResolvedValue({ ok: true, id: 'p1', version: 2, code: 'TR-1' });
  m.careFromLast.mockResolvedValue({ care: 'Wipe.', from: 'Ring' });
  m.codeTaken.mockResolvedValue(true);
});

describe('quick add actions', () => {
  const nothingRead = () =>
    expect([m.quickAdd, m.careFromLast, m.codeTaken, m.revalidatePath].flatMap((mock) => mock.mock.calls)).toEqual([]);

  it.each([
    ['forbidden', 'forbidden'],
    ['sign_in', 'signed_out'],
    ['change_password', 'signed_out'],
    ['enrol_code', 'signed_out'],
    ['enter_code', 'signed_out'],
  ] as const)('answers a %s visitor without a redirect and reads nothing', async (outcome, reason) => {
    m.requireAdmin.mockRejectedValue(new AdminAccessError(outcome));
    if (outcome === 'sign_in') m.getSession.mockResolvedValue(null);
    expect(await quickAddAction(input)).toMatchObject({ ok: false, reason });
    expect(await careFromLastAction('c')).toBeNull();
    expect(await codeTakenAction('TR-1')).toBe(false);
    expect(m.requireAdmin.mock.calls).toEqual(Array(3).fill(['products.edit', { cookieOnlyWhenSignedIn: true }]));
    nothingRead();
  });

  it('adds nothing for someone else signed in since the sheet was opened', async () => {
    expect(await quickAddAction({ ...input, person: 'u2' })).toMatchObject({ ok: false, reason: 'other_person' });
    m.requireAdmin.mockRejectedValue(new AdminAccessError('enter_code'));
    expect(await quickAddAction({ ...input, person: 'u2' })).toMatchObject({ ok: false, reason: 'other_person' });
    nothingRead();
  });

  it('passes on only the known fields and redraws after adding', async () => {
    const sent = {
      ...input,
      extra: 1,
      details: { ...input.details, state: 'published' },
      sizes: [{ ...input.sizes[0]!, priceInput: {} }],
      prices: [{ ...input.prices[0]!, handSet: true }],
    };
    expect(await quickAddAction(sent)).toEqual({ ok: true, id: 'p1', version: 2, code: 'TR-1' });
    expect(m.quickAdd).toHaveBeenCalledWith(viewer, service);
    const [, passed] = m.quickAdd.mock.calls[0] as [unknown, typeof input];
    expect(Object.keys(passed.details)).toEqual(Object.keys(input.details));
    expect(m.revalidatePath).toHaveBeenCalledWith('/admin', 'layout');
  });

  it('does not redraw after a refusal, and reads care and codes', async () => {
    m.quickAdd.mockResolvedValue({ ok: false, reason: 'duplicate_code', message: 'Taken.' });
    expect(await quickAddAction(null as never)).toMatchObject({ ok: false });
    expect(m.revalidatePath).not.toHaveBeenCalled();
    expect(await careFromLastAction('c')).toEqual({ care: 'Wipe.', from: 'Ring' });
    expect(await codeTakenAction('TR-1')).toBe(true);
    expect(m.careFromLast).toHaveBeenCalledWith(viewer, 'c');
    expect(m.codeTaken).toHaveBeenCalledWith(viewer, 'TR-1');
  });
});

describe('the next code', () => {
  it('is the free one of the category, and nothing for someone signed out', async () => {
    m.suggestProductCode.mockResolvedValue({ ok: true, code: 'RNG-0002' });
    expect(await nextCodeAction('c')).toBe('RNG-0002');
    m.requireAdmin.mockRejectedValue(new AdminAccessError('sign_in'));
    expect(await nextCodeAction('c')).toBeNull();
    expect(m.suggestProductCode).toHaveBeenCalledTimes(1);
  });
});
