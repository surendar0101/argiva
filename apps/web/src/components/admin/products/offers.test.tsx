import type { SavedPrice } from '@argiva/domain';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Link from 'next/link';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProductOffers } from '../../../server/admin/offers';
import type { ProductView } from '../../../server/admin/product-reads';
import type { PricingFormState } from '../form-state';
import { product as base, silver } from './fixtures';
import { OfferForm } from './offer-form';
import { PriceStep } from './price-step';

vi.mock('../navigate', () => ({ reloadPage: vi.fn() }));
afterEach(cleanup);

type Action = (data: FormData) => Promise<PricingFormState>;
const action = (state: PricingFormState = { status: 'saved', message: 'Saved.' }) => vi.fn<Action>().mockResolvedValue(state);
const sent = (spy: ReturnType<typeof action>, call = 0) => Object.fromEntries(spy.mock.calls[call]![0]);

const price = (typed: number): SavedPrice => ({
  beforeGstPaise: typed,
  finalPaise: Math.round(typed * 1.03),
  handSet: false,
  input: { method: 'piece_rate', typedPricePaise: typed, rounding: { stepPaise: 100, mode: 'nearest' }, gst: { enabled: true, rateBasisPoints: 300 } },
});

/** A product counted by size with one priced size, Rs 800 before GST (Rs 824 with GST). */
const bySize: ProductView = {
  ...base,
  tracking: 'count' as const,
  pieces: [],
  sizes: [{ ...base.sizes[0]!, price: price(80000) }],
};
const none = { version: 0, offer: null };
const offers = (over: Partial<ProductOffers> = {}): ProductOffers => ({
  today: '2026-12-15',
  product: none,
  sizes: { z12: none },
  pieces: {},
  waiting: {},
  ...over,
});
const step = (role: string, data: ProductOffers | undefined, save = action(), productView = bySize) =>
  render(
    <PriceStep
      product={productView}
      role={role}
      silver={silver}
      suggestions={{}}
      stale={new Set()}
      actions={{ savePrice: action(), saveCharges: action(), savePieceCharges: action(), saveOffer: save }}
      offers={data}
      sizesLink="step 3"
      decideLink={(label) => <Link href="/admin">{label}</Link>}
      next={null}
    />,
  );

describe('the offer form', () => {
  const target = { type: 'size' as const, id: 'z12', name: 'Size 12', version: 0 };

  it('sends the price, dates and version for a size', async () => {
    const save = action();
    render(<OfferForm action={save} target={target} manager={false} current={null} />);
    await userEvent.type(screen.getByLabelText(/Offer price of Size 12 in rupees, before GST/), '700');
    await userEvent.type(screen.getByLabelText(/starts on/), '2026-12-20');
    await userEvent.type(screen.getByLabelText(/ends on/), '2026-12-31');
    await userEvent.click(screen.getByRole('button', { name: 'Save offer for Size 12' }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(sent(save)).toEqual({ targetType: 'size', targetId: 'z12', expectedVersion: '0', value: '700', startsOn: '2026-12-20', endsOn: '2026-12-31' });
  });

  it('asks for a percentage for a whole product, and says what a Manager’s send does', async () => {
    const save = action();
    render(<OfferForm action={save} target={{ type: 'product', id: 'p1', name: 'Kada', version: 2 }} manager current={null} />);
    expect(screen.getByLabelText(/Percentage off every size and piece of Kada/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Percentage off/), '12.5');
    await userEvent.click(screen.getByRole('button', { name: 'Send offer for Kada for approval' }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(sent(save)).toMatchObject({ targetType: 'product', expectedVersion: '2', value: '12.5' });
  });

  it('starts from the offer in use, with native date boxes, and explains every box', () => {
    const { container } = render(
      <OfferForm action={action()} target={{ ...target, version: 3 }} manager={false} current={{ priceBeforeGstPaise: 70050, startsOn: '2026-12-20', endsOn: null }} />,
    );
    expect(screen.getByLabelText(/Offer price of Size 12/)).toHaveValue('700.50');
    expect(screen.getByLabelText(/starts on/)).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText(/starts on/)).toHaveValue('2026-12-20');
    expect(screen.getByLabelText(/ends on/)).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Save offer for Size 12' })).toBeInTheDocument();
    for (const control of container.querySelectorAll<HTMLElement>('input:not([type="hidden"])')) {
      expect(control, control.getAttribute('name') ?? '').toHaveAccessibleDescription(/\S/);
    }
  });

  it('shows a refusal beside the box it is about', async () => {
    const save = action({ status: 'error', field: 'value', message: 'An offer must be lower than the normal price of ₹824. Enter a lower price.' });
    render(<OfferForm action={save} target={target} manager={false} current={null} />);
    await userEvent.type(screen.getByLabelText(/Offer price of/), '900');
    await userEvent.click(screen.getByRole('button', { name: 'Save offer for Size 12' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('lower than the normal price of ₹824');
    expect(screen.getByLabelText(/Offer price of/)).toHaveAccessibleDescription(/lower than the normal price/);
  });
});

describe('offers on the price step', () => {
  it('shows the normal price and, for a running offer, what customers will see, once saying shoppers see offers later', () => {
    step('owner', offers({ sizes: { z12: { version: 1, offer: { priceBeforeGstPaise: 70000, startsOn: null, endsOn: '2026-12-31' } } } }));
    const card = within(screen.getByRole('listitem', { name: 'Size 12' }));
    expect(card.getByText(/Price in use:/)).toHaveTextContent('₹824');
    expect(card.getByText(/Offer: ₹700 before GST/)).toHaveTextContent('Runs until 31 December 2026');
    expect(card.getByText(/Customers will see/)).toHaveTextContent('₹721 with GST (₹700 before GST), instead of ₹824');
    expect(screen.getAllByText(/Shoppers see an offer while it runs/)).toHaveLength(1);
  });

  it('says an offer that is not below the price is ignored, and that nothing applies', () => {
    step('owner', offers({ sizes: { z12: { version: 1, offer: { priceBeforeGstPaise: 90000, startsOn: null, endsOn: null } } } }));
    const card = within(screen.getByRole('listitem', { name: 'Size 12' }));
    expect(card.getByText(/Offer: ₹900 before GST/)).toHaveTextContent('Ignored: not below the normal price');
    expect(card.queryByText(/Customers will see/)).not.toBeInTheDocument();
  });

  it('says an offer starts later, and shows nothing for customers yet', () => {
    step('owner', offers({ sizes: { z12: { version: 1, offer: { priceBeforeGstPaise: 70000, startsOn: '2026-12-20', endsOn: null } } } }));
    const card = within(screen.getByRole('listitem', { name: 'Size 12' }));
    expect(card.getByText(/Offer: ₹700 before GST/)).toHaveTextContent('Starts 20 December 2026');
    expect(card.queryByText(/Customers will see/)).not.toBeInTheDocument();
  });

  it('applies the whole-product percentage to each item that has a price, and says where it comes from', () => {
    step('owner', offers({ product: { version: 1, offer: { percentBasisPoints: 1000, startsOn: null, endsOn: null } } }));
    expect(screen.getByRole('heading', { name: 'Offer for the whole product' })).toBeInTheDocument();
    const card = within(screen.getByRole('listitem', { name: 'Size 12' }));
    expect(card.getByText(/Customers will see/)).toHaveTextContent('₹742 with GST (₹720 before GST)');
    expect(card.getByText(/Customers will see/)).toHaveTextContent('whole-product offer');
  });

  it('opens the form from a small disclosure, and changes it from "Change the offer"', async () => {
    const save = action();
    step('owner', offers(), save);
    expect(screen.getByLabelText(/Offer price of Size 12/)).not.toBeVisible();
    await userEvent.click(within(screen.getByRole('listitem', { name: 'Size 12' })).getByText('Add an offer'));
    await userEvent.type(screen.getByLabelText(/Offer price of Size 12/), '700');
    await userEvent.click(screen.getByRole('button', { name: 'Save offer for Size 12' }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(sent(save)).toMatchObject({ targetType: 'size', targetId: 'z12', value: '700' });
  });

  it('offers to change and remove an offer that exists', async () => {
    const save = action();
    step('owner', offers({ sizes: { z12: { version: 4, offer: { priceBeforeGstPaise: 70000, startsOn: null, endsOn: null } } } }), save);
    await userEvent.click(screen.getByText('Change the offer'));
    expect(screen.getByLabelText(/Offer price of Size 12/)).toHaveValue('700');
    await userEvent.click(screen.getByRole('button', { name: 'Remove the offer on Size 12' }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(sent(save)).toEqual({ targetType: 'size', targetId: 'z12', expectedVersion: '4', remove: 'yes' });
  });

  it('lets a Manager send an offer, and says it goes to the Owner', () => {
    step('manager', offers());
    expect(screen.getAllByText(/An offer you send goes to the Owner/).length).toBeGreaterThan(0);
  });

  it('shows a Catalog Editor the offers and nothing to change', () => {
    step('catalog_editor', offers({ sizes: { z12: { version: 1, offer: { priceBeforeGstPaise: 70000, startsOn: null, endsOn: null } } } }));
    const card = within(screen.getByRole('listitem', { name: 'Size 12' }));
    expect(card.getByText(/Offer: ₹700 before GST/)).toBeInTheDocument();
    expect(screen.queryByText('Change the offer')).not.toBeInTheDocument();
    expect(screen.queryByText('Add an offer')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /offer/i })).not.toBeInTheDocument();
  });

  it('names a waiting offer request, and links the Owner to deciding it', () => {
    const waiting = { id: 'r1', targetType: 'size_offer' as const, offer: { priceBeforeGstPaise: 60000, startsOn: null, endsOn: null }, requestedBy: { id: 'u2', name: 'Meera' }, createdAt: new Date('2026-12-14T06:00:00Z') };
    step('owner', offers({ waiting: { z12: waiting } }));
    const card = within(screen.getByRole('listitem', { name: 'Size 12' }));
    expect(card.getByText(/An offer of ₹600 before GST, asked by Meera/)).toHaveTextContent('waiting for the Owner');
    expect(card.getByRole('link', { name: 'Approve or reject it' })).toBeInTheDocument();
  });

  it('shows no offer parts when the offers could not be read', () => {
    step('owner', undefined);
    expect(screen.queryByText(/Offer/)).not.toBeInTheDocument();
    expect(screen.queryByText('Add an offer')).not.toBeInTheDocument();
  });

  it('does not offer an offer on a size that has no price', () => {
    step('owner', offers(), action(), { ...bySize, sizes: [{ ...bySize.sizes[0]!, price: null }] });
    expect(screen.queryByText('Add an offer')).not.toBeInTheDocument();
    expect(screen.getByText(/Set a price before adding an offer/)).toBeInTheDocument();
  });

  it('still offers to remove an offer when the price was cleared, and offers no way to add one', async () => {
    const save = action();
    const offered = { z12: { version: 4, offer: { priceBeforeGstPaise: 70000, startsOn: null, endsOn: null } } };
    step('owner', offers({ sizes: offered }), save, { ...bySize, sizes: [{ ...bySize.sizes[0]!, price: null }] });
    expect(screen.getByText(/Set a price before adding an offer/)).toBeInTheDocument();
    expect(screen.queryByText('Add an offer')).not.toBeInTheDocument();
    expect(screen.queryByText('Change the offer')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove the offer on Size 12' }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(sent(save)).toEqual({ targetType: 'size', targetId: 'z12', expectedVersion: '4', remove: 'yes' });
  });

  it('announces a removal and keeps it on screen after the offer is gone', async () => {
    const save = action({ status: 'saved', message: 'The offer was removed.' });
    const props = (data: ProductOffers) => ({
      product: bySize,
      role: 'owner',
      silver,
      suggestions: {},
      stale: new Set<string>(),
      actions: { savePrice: action(), saveCharges: action(), savePieceCharges: action(), saveOffer: save },
      offers: data,
      sizesLink: 'step 3',
      decideLink: (label: string) => <Link href="/admin">{label}</Link>,
      next: null,
    });
    const { rerender } = render(
      <PriceStep {...props(offers({ sizes: { z12: { version: 1, offer: { priceBeforeGstPaise: 70000, startsOn: null, endsOn: null } } } }))} />,
    );
    await userEvent.click(screen.getByText('Change the offer'));
    await userEvent.click(screen.getByRole('button', { name: 'Remove the offer on Size 12' }));
    await screen.findByText('The offer was removed.');
    // The page is read again and the offer is gone.
    rerender(<PriceStep {...props(offers({ sizes: { z12: { version: 2, offer: null } } }))} />);
    const status = screen.getByText('The offer was removed.');
    expect(status.closest('[role="status"]')).not.toBeNull();
    expect(status).toHaveFocus();
  });

  it('leaves out the offer form of an archived product', () => {
    step('owner', offers(), action(), { ...bySize, state: 'archived' });
    expect(screen.queryByText('Add an offer')).not.toBeInTheDocument();
  });
});

describe('waiting prices and offers on the price step', () => {
  const requestedBy = { id: 'u1', name: 'Meena' };
  const createdAt = new Date('2026-12-14T06:00:00Z');
  const waitingOffer = (targetType: 'product_offer' | 'size_offer', typed: number) => ({
    id: targetType,
    targetType,
    offer: { priceBeforeGstPaise: typed, startsOn: null, endsOn: null },
    requestedBy,
    createdAt,
  });
  // Given to the screen whatever the role: it must not rely on the read to hold them back.
  const given = () => ({
    data: offers({
      sizes: { z12: { version: 1, offer: { priceBeforeGstPaise: 70000, startsOn: null, endsOn: null } } },
      waiting: { p1: waitingOffer('product_offer', 61100), z12: waitingOffer('size_offer', 62200) },
    }),
    view: {
      ...bySize,
      id: 'p1',
      pendingPriceRequests: [{ id: 'r1', targetType: 'size_price' as const, targetId: 'z12', price: price(90000), requestedBy, createdAt }],
    },
  });

  it('shows an editor no waiting amount, requester or date, and still shows the offers in use', () => {
    const { data, view } = given();
    const { container } = step('catalog_editor', data, action(), view);
    expect(container.innerHTML).not.toMatch(/Meena|927|611|622|14 Dec|waiting for the Owner/);
    // The offer in use on the size: Rs 700 before GST, Rs 721 with GST.
    expect(container).toHaveTextContent('₹721');
  });

  it('shows a Manager the waiting price and offers, and who asked', () => {
    const { data, view } = given();
    const { container } = step('manager', data, action(), view);
    expect(container).toHaveTextContent('A price of ₹927');
    expect(container).toHaveTextContent('asked by Meena');
    expect(container).toHaveTextContent('14 Dec');
    expect(container).toHaveTextContent('611');
    expect(container).toHaveTextContent('622');
  });
});
