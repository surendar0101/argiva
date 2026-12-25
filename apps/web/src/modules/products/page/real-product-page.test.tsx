import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ProductDesk } from '../desk';
import { RealProductPage } from './real-product-page';

vi.mock('../desk', () => ({ realDesk: (viewer: { role: string }) => ({ role: viewer.role }) }));
vi.mock('./product-page', () => ({ ProductPage: ({ desk }: { desk: ProductDesk }) => <p>{desk.role}</p> }));

afterEach(cleanup);

it('follows the role when it changes while the page is open', () => {
  const page = {} as Omit<Parameters<typeof RealProductPage>[0], 'viewer'>;
  const drawn = render(<RealProductPage {...page} viewer={{ id: 'u1', role: 'manager' }} />);
  drawn.rerender(<RealProductPage {...page} viewer={{ id: 'u1', role: 'owner' }} />);
  expect(screen.getByText('owner')).toBeInTheDocument();
});
