import { describe, expect, it } from 'vitest';
import type { PendingRequest } from '../../../server/admin/change-requests';
import { approvalView } from './approval-view';

const base = {
  id: 'r1',
  targetType: 'size_offer' as const,
  targetId: 's1',
  batchId: null,
  name: 'Toe ring',
  target: 'Size 12',
  product: { id: 'p1', code: 'TR-1' },
  normal: null,
  requestedBy: { id: 'u1', name: 'Meena' },
  createdAt: new Date('2026-12-10T06:00:00Z'),
  stale: false,
  nameTaken: false,
};
const offer = { priceBeforeGstPaise: 70000, startsOn: null, endsOn: null };

describe('approvalView for an offer', () => {
  it('sets out the new offer and the product', () => {
    const view = approvalView({ ...base, before: null, after: offer, removes: false });
    expect(view).toMatchObject({ kind: 'size_offer', target: 'Size 12', productCode: 'TR-1', isNew: true, removes: false, unreadable: false });
    expect(view.rows[0]).toEqual({ label: 'Offer', before: null, after: '₹700 before GST', change: null });
  });

  it('shows the price in use of a size or piece', () => {
    const normal = { beforeGstPaise: 80000, finalPaise: 82400, handSet: false, input: { method: 'piece_rate', rounding: { stepPaise: 100, mode: 'nearest' }, gst: { enabled: true, rateBasisPoints: 300 } } };
    expect(approvalView({ ...base, before: null, after: offer, removes: false, normal } as unknown as PendingRequest).normalText).toBe('₹824 with GST (₹800 before GST)');
  });

  it('shows a removal as the old offer going, not as unreadable', () => {
    const view = approvalView({ ...base, before: offer, after: null, removes: true });
    expect(view.unreadable).toBe(false);
    expect(view.rows[0]).toMatchObject({ before: '₹700 before GST', after: null, change: 'Removed' });
  });

  it('says a request that cannot be read is unreadable', () => {
    const view = approvalView({ ...base, before: null, after: null, removes: false });
    expect(view).toMatchObject({ unreadable: true, rows: [] });
  });
});
