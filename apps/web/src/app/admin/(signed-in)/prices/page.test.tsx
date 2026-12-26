import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pieceRateRow, reviewRow, rounding } from '../../../../components/admin/prices/fixtures';
import PricesPage, { metadata } from './page';

const m = vi.hoisted(() => ({
  openAdminPage: vi.fn(),
  listPriceReview: vi.fn(),
  listPieceRatePrices: vi.fn(),
  listShopCategories: vi.fn(),
  listCategories: vi.fn(),
  reviewAction: vi.fn(),
  silverRatesAction: vi.fn(),
  pieceRateAction: vi.fn(),
  offersAction: vi.fn(),
}));
vi.mock('../../../../server/admin/open-admin', () => ({ openAdminPage: m.openAdminPage }));
vi.mock('../../../../server/admin/price-review', () => ({ listPriceReview: m.listPriceReview, listPieceRatePrices: m.listPieceRatePrices }));
vi.mock('../../../../server/admin/product-reads', () => ({ listShopCategories: m.listShopCategories }));
vi.mock('../../../../server/admin/categories', () => ({ listCategories: m.listCategories }));
vi.mock('./actions', () => ({ publishAction: vi.fn(), reviewAction: m.reviewAction, silverRatesAction: m.silverRatesAction, pieceRateAction: m.pieceRateAction, offersAction: m.offersAction }));
vi.mock('@argiva/config', () => ({ getConfig: () => ({ shopLookId: 'chandni' }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));

const person = { id: 'u1', name: 'Asha', email: 'asha@example.test' };
const as = (role: 'owner' | 'manager' | 'catalog_editor') => m.openAdminPage.mockResolvedValue({ allowed: true, viewer: { ...person, role } });
const open = async (tab?: string) => render(await PricesPage({ searchParams: Promise.resolve(tab ? { tab } : {}) }));

beforeEach(() => {
  vi.resetAllMocks();
  m.listPriceReview.mockResolvedValue({
    ok: true,
    rows: [reviewRow({ productName: 'Kada', shopCategoryId: 's1', silverCategoryId: 'v1' })],
    gst: { enabled: false, rateBasisPoints: 300 },
  });
  m.listPieceRatePrices.mockResolvedValue({
    ok: true,
    rows: [pieceRateRow({ productName: 'Toe ring', shopCategoryId: 's1' })],
    rounding,
    gst: { enabled: false, rateBasisPoints: 300 },
  });
  m.pieceRateAction.mockResolvedValue({
    ok: true,
    rows: [pieceRateRow({ productName: 'Toe ring', shopCategoryId: 's1' })],
    rounding,
    gst: { enabled: false, rateBasisPoints: 300 },
    workedOut: [],
  });
  m.listShopCategories.mockResolvedValue({ ok: true, categories: [{ id: 's1', name: 'Bangles', active: true }, { id: 's2', name: 'Unused', active: true }] });
  m.silverRatesAction.mockResolvedValue({
    ok: true,
    categories: [
      { id: 'v1', name: '92.5 silver', ratePaisePerGram: 8600, version: 1, active: true },
      { id: 'v2', name: 'Unused silver', ratePaisePerGram: 7000, version: 1, active: true },
    ],
  });
  m.reviewAction.mockResolvedValue({
    ok: true,
    rows: [reviewRow({ productName: 'Kada', shopCategoryId: 's1', silverCategoryId: 'v1' })],
    gst: { enabled: false, rateBasisPoints: 300 },
  });
});
afterEach(cleanup);

describe('the prices page', () => {
  it('is titled Prices', () => {
    expect(metadata.title).toBe('Prices');
  });

  it('links to the same screens in Practice, on any part', async () => {
    as('owner');
    await open();
    expect(screen.getByRole('link', { name: 'Try it in Practice' })).toHaveAttribute('href', '/admin/playground?tab=products&view=prices');
    cleanup();
    await open('many');
    expect(screen.getByRole('link', { name: 'Try it in Practice' })).toHaveAttribute('href', '/admin/playground?tab=products&view=prices');
  });

  it('refuses a role without the price permission and reads nothing', async () => {
    m.openAdminPage.mockResolvedValue({ allowed: false, viewer: { ...person, role: 'catalog_editor' } });
    await open();
    expect(m.openAdminPage).toHaveBeenCalledWith('products.price');
    expect(screen.getByRole('heading', { level: 1, name: 'You cannot open this page' })).toBeInTheDocument();
    for (const read of [m.listPriceReview, m.listPieceRatePrices, m.listShopCategories, m.listCategories]) {
      expect(read).not.toHaveBeenCalled();
    }
  });

  it('shows the Owner the rate change first, with three parts as links', async () => {
    as('owner');
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Prices' })).toBeInTheDocument();
    const tabs = within(screen.getByRole('navigation', { name: 'Price screens' }));
    expect(tabs.getByRole('link', { name: 'Rate change' })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getByRole('link', { name: 'Rate change' })).toHaveAttribute('href', '/admin/prices');
    expect(tabs.getByRole('link', { name: 'Offers' })).toHaveAttribute('href', '/admin/prices?tab=offers');
    expect(tabs.getByRole('link', { name: 'Change many' })).toHaveAttribute('href', '/admin/prices?tab=many');
    expect(await screen.findByRole('checkbox', { name: /Tick Kada/ })).toBeChecked();
    expect(screen.getByRole('navigation', { name: 'Steps' })).toBeInTheDocument();
    expect(m.openAdminPage.mock.invocationCallOrder[0]).toBeLessThan(m.listShopCategories.mock.invocationCallOrder[0]!);
  });

  it('offers only the categories the rows use', async () => {
    as('owner');
    await open();
    expect(await screen.findByRole('option', { name: 'Bangles' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Unused' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: '92.5 silver' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Unused silver' })).not.toBeInTheDocument();
  });

  it('tells a Manager their prices go to the Owner', async () => {
    as('manager');
    await open();
    expect(screen.getByText(/sent to the Owner for approval/)).toBeInTheDocument();
  });

  it('tells the Owner they apply at once', async () => {
    as('owner');
    await open();
    expect(screen.getByText(/apply at once/)).toBeInTheDocument();
  });

  it('shows the second tab for changing many prices, from the same address with ?tab=many', async () => {
    as('manager');
    await open('many');
    const tabs = within(screen.getByRole('navigation', { name: 'Price screens' }));
    expect(tabs.getByRole('link', { name: 'Change many' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByRole('checkbox', { name: /Tick Toe ring/ })).not.toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Amount' })).toBeInTheDocument();
    expect(m.listPriceReview).not.toHaveBeenCalled();
  });

  it('shows the offers, and reads no prices for them', async () => {
    m.offersAction.mockResolvedValue({ ok: true, rows: [], newWaiting: 0 });
    as('owner');
    await open('offers');
    expect(screen.getByRole('link', { name: 'Offers' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByText('No running offers.')).toBeInTheDocument();
    for (const read of [m.listPriceReview, m.listPieceRatePrices, m.listShopCategories, m.listCategories]) expect(read).not.toHaveBeenCalled();
  });

  it('treats any other tab as the rate change', async () => {
    as('owner');
    await open('nonsense');
    expect(await screen.findByRole('navigation', { name: 'Steps' })).toBeInTheDocument();
    expect(m.pieceRateAction).not.toHaveBeenCalled();
  });

  it('says plainly when change many cannot be read', async () => {
    as('owner');
    m.pieceRateAction.mockResolvedValue({ ok: false, reason: 'unavailable', message: 'Something went wrong.' });
    await open('many');
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('says plainly when the categories cannot be read', async () => {
    as('owner');
    m.listShopCategories.mockResolvedValue({ ok: false, reason: 'unavailable', message: 'Categories gone.' });
    await open();
    expect(screen.getByRole('alert')).toHaveTextContent('Categories gone.');
  });
});
