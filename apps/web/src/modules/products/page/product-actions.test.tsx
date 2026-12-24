import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setup } from './test-page';

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
// Practice's own way around, as `ProductNavProvider` gives it.
vi.mock('../nav', async (real) => ({ ...(await real<typeof import('../nav')>()), useProductRouter: () => ({ ...router, refresh: () => {} }) }));
afterEach(cleanup);

describe('a button action on a page out of date', () => {
  it('asks for the page through the product screens own router, so Practice asks Next for nothing', async () => {
    const run = setup({ over: { state: 'archived' } });
    await run.settle();
    router.refresh.mockClear();
    run.act.mockResolvedValueOnce({ status: 'error', message: 'Changed meanwhile.', reload: true });
    fireEvent.click(screen.getByRole('button', { name: 'Bring back as a draft' }));
    await run.settle();
    expect(screen.getByText('Changed meanwhile.')).toBeInTheDocument();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
