import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogProduct } from '../../../../test/shop-fixtures';
import type { WhyPrice } from '../../../server/admin/why-price';
import { WhySheet } from './why-sheet';

afterEach(cleanup);

const why = (over: Partial<WhyPrice> = {}): WhyPrice => ({
  lines: [
    { label: 'Silver', detail: '10 g × ₹90 a gram', paise: 90000 },
    { label: 'Making', detail: '10 g × ₹20 a gram', paise: 20000 },
  ],
  totalPaise: 110000,
  roundedPaise: 111000,
  gstPaise: null,
  finalPaise: 111000,
  problem: null,
  was: null,
  typed: null,
  offer: null,
  tile: catalogProduct(),
  ...over,
});

async function show(over: Partial<WhyPrice> = {}, props: Partial<Parameters<typeof WhySheet>[0]> = {}) {
  const load = vi.fn(() => Promise.resolve({ ok: true as const, why: why(over) }));
  render(<WhySheet load={load} lookId="chandni" onClose={() => {}} {...props} />);
  await screen.findByRole('heading', { name: 'How customers will see it' });
  return { load };
}
const row = (label: string) => screen.getByText(label).closest('div')!;

describe('WhySheet', () => {
  it('shows the sums, their total and the rounded price', async () => {
    await show();
    expect(row('Silver')).toHaveTextContent('10 g × ₹90 a gram');
    expect(row('Silver')).toHaveTextContent('₹900');
    expect(row('Total')).toHaveTextContent('₹1,100');
    expect(row('Rounded')).toHaveTextContent('₹1,110');
    expect(screen.getByRole('dialog', { name: 'Why ₹1,110?' })).toBeInTheDocument();
  });

  it('adds GST and what the customer pays', async () => {
    await show({ gstPaise: 3330, finalPaise: 114330 });
    expect(row('GST')).toHaveTextContent('₹33.30');
    expect(row('Customer pays')).toHaveTextContent('₹1,143.30');
  });

  it('calls a typed price "Your price", not "Rounded"', async () => {
    await show({ typed: { paise: 111000, at: null, by: null } });
    expect(row('Your price')).toHaveTextContent('₹1,110');
    expect(screen.queryByText('Rounded')).not.toBeInTheDocument();
  });

  it('calls a price typed on screen "Your price" too', async () => {
    await show({}, { typedPaise: 111000 });
    expect(screen.getByText('Your price')).toBeInTheDocument();
  });

  it('names who typed the price and when', async () => {
    await show({ typed: { paise: 45000, at: new Date('2026-12-03T06:00:00Z'), by: 'Asha' } });
    expect(screen.getByText('Typed by hand: ₹450 on 3 Dec (Asha).')).toBeInTheDocument();
  });

  it('shows no name or date that is not known', async () => {
    await show({ typed: { paise: 45000, at: null, by: null } });
    expect(screen.getByText('Typed by hand: ₹450.')).toBeInTheDocument();
  });

  it('says what the price was and at which rate', async () => {
    await show({ was: { finalPaise: 100000, ratePaisePerGram: 8500 } });
    expect(screen.getByText('Was ₹1,000 when silver was ₹85 a gram.')).toBeInTheDocument();
  });

  it('says a price that differs from the one in use is not published yet', async () => {
    await show({ was: { finalPaise: 100000, ratePaisePerGram: null } });
    expect(screen.getByText('This price is not published yet.')).toBeInTheDocument();
  });

  it('says so of a first price too', async () => {
    await show();
    expect(screen.getByText('This price is not published yet.')).toBeInTheDocument();
  });

  it('says nothing of the price already in use', async () => {
    await show({ was: { finalPaise: 111000, ratePaisePerGram: null } });
    expect(screen.queryByText(/not published/i)).not.toBeInTheDocument();
  });

  it('says "Offer from 25 Dec." for an offer still to come', async () => {
    await show({ offer: { finalPaise: 99900, percentBasisPoints: 1000, startsOn: '2026-12-25', running: false } });
    expect(screen.getByText('Offer from 25 Dec.')).toBeInTheDocument();
    expect(screen.getByText('With the offer (10% off), customers pay ₹999.')).toBeInTheDocument();
    expect(screen.queryByText(/not published/i)).not.toBeInTheDocument();
  });

  it('the tile has no link or button, and wears the shop look', async () => {
    await show();
    const tile = screen.getByRole('article');
    expect(within(tile).getByText(catalogProduct().name)).toBeInTheDocument();
    expect(within(tile).queryByRole('link')).not.toBeInTheDocument();
    expect(within(tile).queryByRole('button')).not.toBeInTheDocument();
    expect(tile.closest('[data-theme]')).toHaveAttribute('data-theme', 'chandni');
  });

  it('says why no price can be worked out, with no tile', async () => {
    const load = () => Promise.resolve({ ok: true as const, why: why({ problem: 'There is no weight.', lines: [], finalPaise: null, tile: null }) });
    render(<WhySheet load={load} lookId="chandni" onClose={() => {}} />);
    expect(await screen.findByText('There is no weight.')).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('offers to try again when it cannot load', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue({ ok: false, reason: 'forbidden', message: 'No.' });
    render(<WhySheet load={load} lookId="chandni" onClose={() => {}} />);
    (await screen.findByRole('button', { name: 'Try again' })).click();
    expect(await screen.findByText('No.')).toBeInTheDocument();
  });
});
