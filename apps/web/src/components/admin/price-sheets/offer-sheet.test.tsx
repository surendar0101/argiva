import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OfferPreviewRow } from '../../../server/admin/bulk-offers';
import { OfferSheet, type OfferSheetProps } from './offer-sheet';

afterEach(cleanup);

const line = (n: number, over: Partial<OfferPreviewRow> = {}): OfferPreviewRow => ({
  productId: `p${n}`,
  name: `Ring ${n}`,
  code: `R-${n}`,
  expectedVersion: n,
  fromPaise: 62000,
  offerFromPaise: 55800,
  replaces: false,
  ownOffers: 0,
  refusal: null,
  ...over,
});
const six = [1, 2, 3, 4, 5, 6].map((n) => line(n));

function show(rows: OfferPreviewRow[] = six, over: Partial<OfferSheetProps> = {}) {
  const preview = vi.fn<OfferSheetProps['preview']>(() => Promise.resolve({ ok: true, rows }));
  const save = vi.fn<OfferSheetProps['save']>(() => new Promise(() => {}));
  const onDone = vi.fn();
  render(<OfferSheet count={rows.length} today="2026-12-20" preview={preview} save={save} onDone={onDone} onClose={() => {}} {...over} />);
  return { preview, save, onDone };
}
const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const ready = async (name: string) => {
  const button = await screen.findByRole('button', { name });
  await vi.waitFor(() => expect(button).toBeEnabled());
  return button;
};
const tap = async (button: HTMLElement) => {
  await act(async () => {
    fireEvent.click(button);
    await Promise.resolve();
  });
};

describe('OfferSheet', () => {
  it('starts an offer on the products', async () => {
    const { preview } = show();
    await ready('Start offer on 6 products');
    expect(preview).toHaveBeenCalledWith({ percentBasisPoints: 1000, startsOn: '2026-12-20', endsOn: null });
    expect(screen.getAllByText('₹620')[0]!.tagName).toBe('S');
    expect(screen.getAllByText('₹558')[0]).toBeInTheDocument();
  });

  it('passes the chosen dates to the preview and schedules a later one', async () => {
    const { preview } = show();
    set('Starts', '2026-12-25');
    set('Ends (optional)', '2026-12-31');
    await ready('Schedule offer for 25 Dec');
    expect(preview).toHaveBeenLastCalledWith({ percentBasisPoints: 1000, startsOn: '2026-12-25', endsOn: '2026-12-31' });
  });

  it('a Manager sends it for approval', async () => {
    show(six, { request: true });
    await ready('Send offer for approval');
  });

  it('says how many offers are replaced', async () => {
    show([line(1, { replaces: true }), line(2, { replaces: true }), line(3)]);
    expect(await screen.findByText('2 already have an offer. Their offers are replaced.')).toBeInTheDocument();
  });

  it('says it of one', async () => {
    show([line(1, { replaces: true })]);
    expect(await screen.findByText('1 already has an offer. Its offer is replaced.')).toBeInTheDocument();
  });

  it('says when rounding leaves the price as it is, when a size keeps its own, and why one is refused', async () => {
    show([line(1, { offerFromPaise: 62000 }), line(2, { ownOffers: 1 }), line(3, { offerFromPaise: null, fromPaise: null, refusal: 'Needs a price.' })]);
    expect(await screen.findByText('No change after rounding')).toBeInTheDocument();
    expect(screen.getByText('1 keeps its own price.')).toBeInTheDocument();
    expect(screen.getByText('Needs a price.')).toBeInTheDocument();
  });

  it('refuses an end before the start', async () => {
    show();
    await ready('Start offer on 6 products');
    set('Ends (optional)', '2026-12-19');
    expect(screen.getByText('Ends before it starts.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start offer on 6 products' })).toBeDisabled();
  });

  it('refuses a percent out of range', () => {
    show();
    set('Percent off', '100');
    expect(screen.getByText('Percent off must be 0.01 to 99.99.')).toBeInTheDocument();
  });

  it('saves once, with each version, and reads Publishing', async () => {
    const { save } = show([line(1), line(2)]);
    const button = await ready('Start offer on 2 products');
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
      await Promise.resolve();
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![0]).toEqual({
      token: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
      items: [
        { productId: 'p1', expectedVersion: 1 },
        { productId: 'p2', expectedVersion: 2 },
      ],
      offer: { percentBasisPoints: 1000, startsOn: '2026-12-20', endsOn: null },
    });
    expect(screen.getByRole('button', { name: 'Publishing…' })).toBeDisabled();
  });

  it('keeps the token for a retry and makes a new one for a different offer', async () => {
    const save = vi.fn<OfferSheetProps['save']>(() => Promise.resolve({ ok: false, reason: 'forbidden', message: 'No.' }));
    show([line(1)], { save });
    await tap(await ready('Start offer on 1 product'));
    expect(screen.getByRole('alert')).toHaveTextContent('No.');
    await tap(await ready('Start offer on 1 product'));
    set('Percent off', '20');
    await tap(await ready('Start offer on 1 product'));
    const tokens = save.mock.calls.map(([input]) => input.token);
    expect(tokens[1]).toBe(tokens[0]);
    expect(tokens[2]).not.toBe(tokens[0]);
  });

  it('hands back what was done', async () => {
    const result = { mode: 'applied' as const, done: 1, withdrawn: 0, skipped: [] };
    const { onDone } = show([line(1)], { save: () => Promise.resolve({ ok: true, ...result }) });
    await tap(await ready('Start offer on 1 product'));
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining(result), '2026-12-20');
  });
});
