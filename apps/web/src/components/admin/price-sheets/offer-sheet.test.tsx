import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogProduct } from '../../../../test/shop-fixtures';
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
  current: null,
  ownOffers: 0,
  refusal: null,
  ...over,
});
const six = [1, 2, 3, 4, 5, 6].map((n) => line(n));

const tile = catalogProduct();

function show(rows: OfferPreviewRow[] = six, over: Partial<OfferSheetProps> = {}) {
  const preview = vi.fn<OfferSheetProps['preview']>(() => Promise.resolve({ ok: true, rows, tile }));
  const save = vi.fn<OfferSheetProps['save']>(() => new Promise(() => {}));
  const onDone = vi.fn();
  render(<OfferSheet count={rows.length} today="2026-12-20" lookId="chandni" preview={preview} save={save} onDone={onDone} onClose={() => {}} {...over} />);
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

/** A second Escape or Android Back closes a dialog whatever the page says. */
async function reopens() {
  expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
  const dialog = screen.getByRole<HTMLDialogElement>('dialog');
  await act(async () => {
    dialog.close();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  expect(dialog.open).toBe(true);
}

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
    expect(screen.getByText('1 size keeps its own price.')).toBeInTheDocument();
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

  it('shows the shop tile of the first product, its offer not published yet', async () => {
    show();
    expect(await screen.findByRole('heading', { name: 'How customers will see it' })).toBeInTheDocument();
    const article = screen.getByRole('article');
    expect(article.closest('[data-theme]')).toHaveAttribute('data-theme', 'chandni');
    expect(article.querySelector('a, button')).toBeNull();
    expect(screen.getByText('This offer is not published yet.')).toBeInTheDocument();
  });

  it('says from when the tile holds for a later offer', async () => {
    show();
    set('Starts', '2026-12-25');
    expect(await screen.findByText('Offer from 25 Dec.')).toBeInTheDocument();
  });

  it('does not say "No change" of a row with no price, nor list it first for that', async () => {
    const none = line(7, { fromPaise: null, offerFromPaise: null });
    show([...six, none]);
    await ready('Start offer on 7 products');
    expect(screen.queryByText('Ring 7')).not.toBeInTheDocument();
    expect(screen.queryByText('No change after rounding')).not.toBeInTheDocument();
  });

  it('says sizes keep their own price', async () => {
    show([line(1, { ownOffers: 2 })]);
    expect(await screen.findByText('2 sizes keep their own price.')).toBeInTheDocument();
  });

  it('cannot send when every product is refused', async () => {
    show([line(1, { refusal: 'Needs a price.', offerFromPaise: null })]);
    await screen.findByText('Needs a price.');
    expect(screen.getByRole('button', { name: 'Start offer on 1 product' })).toBeDisabled();
  });

  it('ignores a late answer for an offer no longer typed', async () => {
    const waiting: ((rows: OfferPreviewRow[]) => void)[] = [];
    const preview: OfferSheetProps['preview'] = () =>
      new Promise((resolve) => waiting.push((rows) => resolve({ ok: true, rows, tile: null })));
    show(six, { preview });
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    set('Percent off', '20');
    await vi.waitFor(() => expect(waiting).toHaveLength(2));
    await act(async () => {
      waiting[1]!([line(1, { name: 'New' })]);
      waiting[0]!([line(1, { name: 'Old' })]);
      await Promise.resolve();
    });
    expect(screen.getByText('New')).toBeInTheDocument();
    expect(screen.queryByText('Old')).not.toBeInTheDocument();
  });

  it('says no answer came, can try again, and tells the caller on closing that something may be saved', async () => {
    const onClose = vi.fn();
    show([line(1)], { save: () => Promise.reject(new Error('x')), onClose });
    await tap(await ready('Start offer on 1 product'));
    expect(screen.getByRole('alert')).toHaveTextContent('No answer came, so it may or may not have gone through. Try again; nothing is sent twice.');
    expect(screen.getByRole('button', { name: 'Start offer on 1 product' })).toBeEnabled();
    await tap(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledWith(true);
  });

  it('keeps the message of a refusal the server answered', async () => {
    const onClose = vi.fn();
    show([line(1)], { save: () => Promise.resolve({ ok: false, reason: 'forbidden', message: 'No.' }), onClose });
    await tap(await ready('Start offer on 1 product'));
    expect(screen.getByRole('alert').textContent).toBe('No.');
    await tap(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledWith(false);
  });

  it('announces that it is sending, locks the close button and stays open', async () => {
    show([line(1)]);
    await tap(await ready('Start offer on 1 product'));
    expect(screen.getByRole('status')).toHaveTextContent('Publishing…');
    await reopens();
  });

  it('does not call a failing caller a failed send', async () => {
    const result = { mode: 'applied' as const, done: 1, withdrawn: 0, skipped: [] };
    const onDone = vi.fn(() => {
      throw new Error('caller');
    });
    // The caller's error is its own: it is left unhandled, so hear it in the runner's place.
    const runners = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection');
    const seen = vi.fn();
    process.on('unhandledRejection', seen);
    show([line(1)], { save: () => Promise.resolve({ ok: true, ...result }), onDone });
    await tap(await ready('Start offer on 1 product'));
    await vi.waitFor(() => expect(seen).toHaveBeenCalled());
    process.off('unhandledRejection', seen);
    for (const listener of runners) process.on('unhandledRejection', listener);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('hands back what was done', async () => {
    const result = { mode: 'applied' as const, done: 1, withdrawn: 0, skipped: [] };
    const { onDone } = show([line(1)], { save: () => Promise.resolve({ ok: true, ...result }) });
    await tap(await ready('Start offer on 1 product'));
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining(result), '2026-12-20');
  });
});
