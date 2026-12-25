// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAccessError } from '../../../../server/auth/guard';
import { saveStockTableAction } from './stock-actions';

const m = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  getSession: vi.fn(),
  revalidatePath: vi.fn(),
  saveStockTable: vi.fn(),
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
vi.mock('next/cache', () => ({ revalidatePath: m.revalidatePath }));
vi.mock('../../../../server/admin/stock-table', () => ({ saveStockTable: m.saveStockTable }));

const viewer = { id: 'u1', name: 'Asha', email: 'asha@example.test', role: 'owner' as const };
const row = { sizeValueId: 's', ticked: true, quantity: 2, weightCentigrams: null, expectedVersion: 1 };
const reweighed = { ...row, seenPriceVersion: 4 };
const input = { person: 'u1', productId: 'p1', expectedVersion: 2, token: 't', rows: [row, { ...row, price: { paise: 100, expectedVersion: 3 } }, reweighed] };

const service = Object.fromEntries(Object.entries(input).filter(([key]) => key !== 'person'));

beforeEach(() => {
  vi.resetAllMocks();
  m.requireAdmin.mockResolvedValue(viewer);
  m.getSession.mockResolvedValue({ user: { id: 'u1' } });
  m.saveStockTable.mockResolvedValue({ ok: true, version: 3, rows: [] });
});

describe('saveStockTableAction', () => {
  const nothingSaved = () => {
    expect(m.saveStockTable).not.toHaveBeenCalled();
    expect(m.revalidatePath).not.toHaveBeenCalled();
  };

  it('asks the guard first and saves nothing when the role does not allow it', async () => {
    m.requireAdmin.mockRejectedValue(new AdminAccessError('forbidden'));
    expect(await saveStockTableAction(input)).toEqual({ ok: false, reason: 'forbidden', message: 'Your role does not allow this.' });
    expect(m.requireAdmin).toHaveBeenCalledWith('stock.edit', { cookieOnlyWhenSignedIn: true });
    nothingSaved();
  });

  it.each(['sign_in', 'change_password', 'enrol_code', 'enter_code'] as const)(
    'answers a %s sign-in without a redirect',
    async (outcome) => {
      m.requireAdmin.mockRejectedValue(new AdminAccessError(outcome));
      if (outcome === 'sign_in') m.getSession.mockResolvedValue(null);
      expect(await saveStockTableAction(input)).toMatchObject({ ok: false, reason: 'signed_out' });
      nothingSaved();
    },
  );

  it('saves nothing for someone else signed in since the page was opened', async () => {
    const other = { ok: false, reason: 'other_person' };
    expect(await saveStockTableAction({ ...input, person: 'u2' })).toMatchObject(other);
    // Also while their own sign-in is unfinished or their role does not allow it.
    for (const outcome of ['enter_code', 'forbidden'] as const) {
      m.requireAdmin.mockRejectedValue(new AdminAccessError(outcome));
      expect(await saveStockTableAction({ ...input, person: 'u2' })).toMatchObject(other);
    }
    nothingSaved();
  });

  it('saves nothing when the page does not say whose it is', async () => {
    expect(await saveStockTableAction({ ...input, person: undefined as never })).toMatchObject({ reason: 'invalid_details' });
    nothingSaved();
  });

  it('passes on only the known fields and redraws after a save', async () => {
    const sent = {
      ...input,
      extra: 1,
      rows: [{ ...row, extra: 1 }, { ...row, price: { paise: 100, expectedVersion: 3, extra: 1 } }, { ...reweighed, extra: 1 }],
    };
    expect(await saveStockTableAction(sent)).toEqual({ ok: true, version: 3, rows: [] });
    expect(m.saveStockTable).toHaveBeenCalledWith(viewer, service);
    const [, passed] = m.saveStockTable.mock.calls[0] as [unknown, typeof input];
    expect(passed).not.toHaveProperty('person');
    expect(passed.rows[0]).not.toHaveProperty('price');
    expect(m.revalidatePath).toHaveBeenCalledWith('/admin', 'layout');
  });

  it('does not redraw after a refusal, and leaves junk for the service to refuse', async () => {
    m.saveStockTable.mockResolvedValue({ ok: false, reason: 'stale', message: 'Old.' });
    expect(await saveStockTableAction({ ...input, rows: 'x' as never })).toMatchObject({ ok: false });
    expect(await saveStockTableAction(null as never)).toMatchObject({ ok: false });
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });
});
