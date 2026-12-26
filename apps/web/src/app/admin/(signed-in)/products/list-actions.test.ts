import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ openAdminAction: vi.fn(), matchingProductIds: vi.fn() }));
vi.mock('../../../../server/admin/open-admin', () => ({ openAdminAction: m.openAdminAction }));
vi.mock('../../../../server/admin/bulk-offers', () => ({ matchingProductIds: m.matchingProductIds }));
vi.mock('../../../../server/admin/product-list', () => ({}));

const { matchingIdsAction } = await import('./list-actions');
const query = { chip: 'all' } as Parameters<typeof matchingIdsAction>[0];

beforeEach(() => vi.resetAllMocks());

describe('matchingIdsAction', () => {
  it('asks the price gate and reads nothing for someone refused', async () => {
    m.openAdminAction.mockResolvedValue({ allowed: false });
    expect(await matchingIdsAction(query)).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(m.openAdminAction).toHaveBeenCalledWith('products.price');
    expect(m.matchingProductIds).not.toHaveBeenCalled();
  });

  it('reads with the viewer the gate gave', async () => {
    const viewer = { id: 'u1' };
    m.openAdminAction.mockResolvedValue({ allowed: true, viewer });
    m.matchingProductIds.mockResolvedValue({ ok: true, ids: [], total: 0 });
    expect(await matchingIdsAction(query)).toEqual({ ok: true, ids: [], total: 0 });
    expect(m.matchingProductIds).toHaveBeenCalledWith(viewer, query);
  });
});
