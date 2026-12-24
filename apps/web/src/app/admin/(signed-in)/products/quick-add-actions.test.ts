// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { careFromLastAction, codeTakenAction, quickAddAction } from './quick-add-actions';

const m = vi.hoisted(() => ({
  openAdminAction: vi.fn(),
  revalidatePath: vi.fn(),
  quickAdd: vi.fn(),
  careFromLast: vi.fn(),
  codeTaken: vi.fn(),
}));
vi.mock('../../../../server/admin/open-admin', () => ({ openAdminAction: m.openAdminAction }));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidatePath }));
vi.mock('../../../../server/admin/quick-add', () => ({ quickAdd: m.quickAdd, careFromLast: m.careFromLast, codeTaken: m.codeTaken }));

const viewer = { id: 'u1', name: 'Asha', email: 'asha@example.test', role: 'owner' as const };
const input = {
  token: 't',
  details: { name: 'Toe ring', code: '', categoryId: 'c', tracking: 'count' as const, method: 'piece_rate' as const },
  sizes: [{ sizeValueId: null, quantity: 1 }],
  prices: [{ sizeValueId: null, paise: 100 }],
};

beforeEach(() => {
  vi.resetAllMocks();
  m.openAdminAction.mockResolvedValue({ allowed: true, viewer });
  m.quickAdd.mockResolvedValue({ ok: true, id: 'p1', version: 2, code: 'TR-1' });
  m.careFromLast.mockResolvedValue({ care: 'Wipe.', from: 'Ring' });
  m.codeTaken.mockResolvedValue(true);
});

describe('quick add actions', () => {
  it('each ask the guard first and read nothing when refused', async () => {
    m.openAdminAction.mockResolvedValue({ allowed: false, message: 'No.' });
    expect(await quickAddAction(input)).toEqual({ ok: false, reason: 'forbidden', message: 'No.' });
    expect(await careFromLastAction('c')).toBeNull();
    expect(await codeTakenAction('TR-1')).toBe(false);
    expect(m.openAdminAction.mock.calls).toEqual([['products.edit'], ['products.edit'], ['products.edit']]);
    expect([m.quickAdd, m.careFromLast, m.codeTaken, m.revalidatePath].flatMap((mock) => mock.mock.calls)).toEqual([]);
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
    expect(m.quickAdd).toHaveBeenCalledWith(viewer, input);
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
