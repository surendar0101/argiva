import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PriceDesk } from './desk';
import { PricesScreen } from './screen';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('../../app/admin/(signed-in)/prices/actions', () => ({}));
afterEach(cleanup);

const offers = () => new Promise(() => {});
const desk = () => ({ space: 'real', role: 'owner', person: 'u1', offers }) as unknown as PriceDesk;
describe('the prices screen', () => {
  it.each([
    ['rate', 'Rate change'],
    ['many', 'Change many'],
    ['offers', 'Offers'],
  ] as const)('has three parts and marks %s as the one open', (part, label) => {
    const content = part === 'offers' ? { part } : { part, problem: 'Gone.' };
    render(<PricesScreen desk={desk()} content={content} />);
    const parts = within(screen.getByRole('navigation', { name: 'Price screens' }));
    expect(parts.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Rate change', '/admin/prices'],
      ['Change many', '/admin/prices?tab=many'],
      ['Offers', '/admin/prices?tab=offers'],
    ]);
    expect(parts.getByRole('link', { current: 'page' })).toHaveTextContent(label);
  });

  it('shows the offers in the third part', () => {
    render(<PricesScreen desk={desk()} content={{ part: 'offers' }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading offers…');
  });

  it('keeps the switch when a part cannot be read', () => {
    render(<PricesScreen desk={desk()} content={{ part: 'rate', problem: 'Something went wrong.' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong.');
    expect(screen.getByRole('link', { name: 'Change many' })).toBeInTheDocument();
  });
});
