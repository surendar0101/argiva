import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gstOff, pieceRateRow, rounding } from '../../components/admin/prices/fixtures';
import type { PriceDesk } from './desk';
import { PricesScreen } from './screen';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('../../app/admin/(signed-in)/prices/actions', () => ({}));
afterEach(cleanup);

const desk = (publish = vi.fn(), role: PriceDesk['role'] = 'owner') => ({ space: 'real', role, person: 'u1', publish }) as unknown as PriceDesk;
const list = { rows: [pieceRateRow({ productName: 'Kada' })], shopCategories: [], rounding, gst: gstOff };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Types a new price into the row, unless one is still there, and confirms. */
async function publishOnce(user: ReturnType<typeof userEvent.setup>) {
  const box = screen.getByRole<HTMLInputElement>('textbox', { name: /Kada/ });
  if (!box.value) await user.type(box, '900');
  await user.click(screen.getByRole('button', { name: 'Publish 1 ticked price' }));
  await user.click(screen.getByRole('button', { name: 'Publish 1 price' }));
}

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

  it('says Offers are coming', () => {
    render(<PricesScreen desk={desk()} content={{ part: 'offers' }} />);
    expect(screen.getByText('Offers are coming in this update.')).toBeInTheDocument();
  });

  it('keeps the switch when a part cannot be read', () => {
    render(<PricesScreen desk={desk()} content={{ part: 'rate', problem: 'Something went wrong.' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong.');
    expect(screen.getByRole('link', { name: 'Change many' })).toBeInTheDocument();
  });

  it('publishes with a token made here, sent again on a retry and new after it went through', async () => {
    const user = userEvent.setup();
    const publish = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'unavailable', message: 'Something went wrong.' })
      .mockResolvedValue({ ok: true, mode: 'applied', done: 1, skipped: [] });
    render(<PricesScreen desk={desk(publish)} content={{ part: 'many', list }} />);
    await publishOnce(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.');
    await publishOnce(user);
    expect(await screen.findByText('Saved 1 price. They apply now.')).toBeInTheDocument();
    await publishOnce(user);
    const sent = publish.mock.calls.map(([input]) => input as { token: string; rows: unknown[] });
    expect(sent).toHaveLength(3);
    expect(sent[0]!.token).toMatch(UUID);
    expect(sent[0]!.rows).toHaveLength(1);
    expect(sent[1]!.token).toBe(sent[0]!.token);
    expect(sent[2]!.token).not.toBe(sent[0]!.token);
  });
});
