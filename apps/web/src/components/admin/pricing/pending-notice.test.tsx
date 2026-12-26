import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PendingRequest } from '../../../server/admin/change-requests';
import { PendingState } from './pending-notice';

vi.mock('../../../modules/products/nav', () => ({ ProductLink: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));
vi.mock('../frame/waiting', () => ({ LinkPending: () => null }));

afterEach(cleanup);

const request = (batchRate: boolean) =>
  ({
    targetType: 'size_price',
    requestedBy: { id: 'm', name: 'Ravi' },
    createdAt: new Date('2026-11-27T09:30:00Z'),
    stale: false,
    nameTaken: false,
    batchRate,
  }) as unknown as PendingRequest;

describe('a waiting price on the product page', () => {
  it('is approved with its batch when a new rate waits with it', () => {
    render(<PendingState pending={{ ok: true, own: false, request: request(true) }} canDecide />);
    expect(screen.getByText(/sent with a new silver rate, so it is approved with its batch/)).toBeInTheDocument();
    expect(screen.queryByText(/Approve or reject it on Today/)).not.toBeInTheDocument();
  });

  it('is otherwise decided on Today', () => {
    render(<PendingState pending={{ ok: true, own: false, request: request(false) }} canDecide />);
    expect(screen.getByText(/Approve or reject it on Today/)).toBeInTheDocument();
  });
});
