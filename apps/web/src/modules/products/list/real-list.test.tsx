import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RealList } from './real-list';
import { forgetList } from './memory';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../../app/admin/(signed-in)/prices/actions', () => ({ previewOffersAction: vi.fn(), saveOffersAction: vi.fn() }));
vi.mock('../../../app/admin/(signed-in)/products/list-actions', () => ({ matchingIdsAction: vi.fn() }));

const row = {
  id: 'p1',
  code: 'RNG-1',
  name: 'Ring 1',
  categoryName: 'Rings',
  state: 'published' as const,
  needsPrice: false,
  waitingPaise: null,
  waitingMine: false,
  sentBack: false,
  price: null,
  offer: null,
  stock: { count: 1, pieces: false, low: false },
  missing: [],
  photo: null,
  changedAt: new Date('2026-12-24T05:12:00Z'),
  changedBy: null,
  waiting: false,
};

afterEach(() => {
  cleanup();
  forgetList();
  window.sessionStorage.clear();
});

describe('the real list', () => {
  it('hands the ticked ids to Change many under the person’s own key, and opens it', async () => {
    render(
      <RealList
        lookId="chandni"
        view={{ q: '', chip: 'all', sort: 'changed', categoryIds: [], silver: [], noPhoto: false }}
        result={{ rows: [row], next: null, total: 1 }}
        counts={Promise.resolve(null)}
        categories={[]}
        viewer={{ id: 'u1', role: 'owner', canEdit: true, canPrice: true }}
        now="2026-12-24T06:00:00Z"
        loadMore={vi.fn()}
        find={vi.fn()}
        count={vi.fn(() => Promise.resolve(null))}
      />,
    );
    await act(() => Promise.resolve());
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tick Ring 1, RNG-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change prices' }));
    expect(window.sessionStorage.getItem('argiva.admin.picked.u1')).toBe('["p1"]');
    expect(router.push).toHaveBeenCalledWith('/admin/prices?tab=many');
  });
});
