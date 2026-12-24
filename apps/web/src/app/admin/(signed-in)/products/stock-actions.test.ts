// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveStockTableAction } from './stock-actions';

const m = vi.hoisted(() => ({ openAdminAction: vi.fn(), revalidatePath: vi.fn(), saveStockTable: vi.fn() }));
vi.mock('../../../../server/admin/open-admin', () => ({ openAdminAction: m.openAdminAction }));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidatePath }));
vi.mock('../../../../server/admin/stock-table', () => ({ saveStockTable: m.saveStockTable }));

const viewer = { id: 'u1', name: 'Asha', email: 'asha@example.test', role: 'owner' as const };
const row = { sizeValueId: 's', ticked: true, quantity: 2, weightCentigrams: null, expectedVersion: 1 };
const input = { productId: 'p1', expectedVersion: 2, token: 't', rows: [row, { ...row, price: { paise: 100, expectedVersion: 3 } }] };

beforeEach(() => {
  vi.resetAllMocks();
  m.openAdminAction.mockResolvedValue({ allowed: true, viewer });
  m.saveStockTable.mockResolvedValue({ ok: true, version: 3, rows: [] });
});

describe('saveStockTableAction', () => {
  it('asks the guard first and saves nothing when refused', async () => {
    m.openAdminAction.mockResolvedValue({ allowed: false, message: 'No.' });
    expect(await saveStockTableAction(input)).toEqual({ ok: false, reason: 'forbidden', message: 'No.' });
    expect(m.openAdminAction).toHaveBeenCalledWith('stock.edit');
    expect(m.saveStockTable).not.toHaveBeenCalled();
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });

  it('passes on only the known fields and redraws after a save', async () => {
    const sent = {
      ...input,
      extra: 1,
      rows: [{ ...row, extra: 1 }, { ...row, price: { paise: 100, expectedVersion: 3, extra: 1 } }],
    };
    expect(await saveStockTableAction(sent)).toEqual({ ok: true, version: 3, rows: [] });
    expect(m.saveStockTable).toHaveBeenCalledWith(viewer, input);
    const [, passed] = m.saveStockTable.mock.calls[0] as [unknown, typeof input];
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
