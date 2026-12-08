import { generateCompositionLabel } from '@argiva/domain';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { choices, product, silver } from '../../../components/admin/products/fixtures';
import ListsPage from '../lists/page';
import CheckPage from './[id]/check/page';
import DetailsPage from './[id]/page';
import PricePage from './[id]/price/page';
import SizesPage from './[id]/sizes/page';
import NewProductPage from './new/page';
import ProductsPage from './page';

const m = vi.hoisted(() => ({
  openAdminPage: vi.fn(),
  getProduct: vi.fn(),
  listProducts: vi.fn(),
  listShopCategories: vi.fn(),
  listCategories: vi.fn(),
  listLists: vi.fn(),
  listPendingRequests: vi.fn(),
  suggestPrices: vi.fn(),
  getLowStockLimit: vi.fn(),
}));
vi.mock('../../../server/admin/open-admin', () => ({ openAdminPage: m.openAdminPage }));
vi.mock('../../../server/admin/product-reads', () => ({
  getProduct: m.getProduct,
  listProducts: m.listProducts,
  listShopCategories: m.listShopCategories,
}));
vi.mock('../../../server/admin/categories', () => ({ listCategories: m.listCategories }));
vi.mock('../../../server/admin/lists', () => ({ listLists: m.listLists }));
vi.mock('../../../server/admin/change-requests', () => ({ listPendingRequests: m.listPendingRequests }));
vi.mock('../../../server/admin/prices', () => ({ suggestPrices: m.suggestPrices }));
vi.mock('../../../server/admin/stock', () => ({ getLowStockLimit: m.getLowStockLimit }));
vi.mock('./actions', () => ({
  saveDetailsAction: vi.fn(),
  suggestCodeAction: vi.fn(),
  copyProductAction: vi.fn(),
  archiveProductAction: vi.fn(),
  restoreProductAction: vi.fn(),
  addPiecesAction: vi.fn(),
  movePieceAction: vi.fn(),
  savePieceWeightAction: vi.fn(),
  saveSizesAction: vi.fn(),
  setQuantityAction: vi.fn(),
  saveChargesAction: vi.fn(),
  savePieceChargesAction: vi.fn(),
  savePriceAction: vi.fn(),
}));
vi.mock('../lists/actions', () => ({ saveSizeListAction: vi.fn(), saveTagAction: vi.fn(), saveLowStockLimitAction: vi.fn() }));
vi.mock('../actions', () => ({ signOutAction: vi.fn() }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT FOUND');
  },
}));

type Role = 'owner' | 'manager' | 'catalog_editor';
const as = (role: Role) =>
  m.openAdminPage.mockResolvedValue({ allowed: true, viewer: { id: 'u1', name: 'Asha', email: 'a@example.test', role } });
const at = { params: Promise.resolve({ id: 'p1' }) };
const found = (over: Partial<typeof product> = {}) => m.getProduct.mockResolvedValue({ ok: true, product: { ...product, ...over } });
const list = async (query: Record<string, string> = {}) => render(await ProductsPage({ searchParams: Promise.resolve(query) }));

const priced = {
  beforeGstPaise: 130000,
  finalPaise: 130000,
  handSet: false,
  input: { method: 'piece_rate' as const, rounding: { stepPaise: 100 as const, mode: 'nearest' as const }, gst: { enabled: false, rateBasisPoints: 300 } },
};
const waiting = {
  id: 'r1',
  targetType: 'piece_price' as const,
  targetId: 'x1',
  price: priced,
  requestedBy: { id: 'u2', name: 'Meena' },
  createdAt: new Date('2026-12-01T09:30:00Z'),
};

beforeEach(() => {
  vi.resetAllMocks();
  as('owner');
  found();
  m.listProducts.mockResolvedValue({ ok: true, products: [] });
  m.listShopCategories.mockResolvedValue({ ok: true, categories: choices.categories });
  m.listCategories.mockResolvedValue({ ok: true, categories: [silver] });
  m.listLists.mockResolvedValue({ ok: true, sizeLists: choices.sizeLists, occasions: choices.occasions, styles: choices.styles });
  m.listPendingRequests.mockResolvedValue({ ok: true, requests: [] });
  m.getLowStockLimit.mockResolvedValue({ ok: true, limit: 1 });
  m.suggestPrices.mockResolvedValue({
    ok: true,
    results: { x1: {
      ok: true,
      lines: [{ id: 'design', name: 'Design charge', amountPaise: 30000, explanation: 'Fixed charge of ₹300', customerVisible: true }],
      silverValuePaise: 100000,
      subtotalPaise: 130000,
      suggestedPaise: 130000,
      chosenPaise: 130000,
      handSet: false,
      gstPaise: 0,
      roundOffPaise: 0,
      finalPaise: 130000,
    } },
  });
});

afterEach(cleanup);

describe('product pages', () => {
  it.each([
    ['the list', () => ProductsPage({ searchParams: Promise.resolve({}) }), 'products.view'],
    ['new product', () => NewProductPage(), 'products.edit'],
    ['details', () => DetailsPage(at), 'products.view'],
    ['sizes', () => SizesPage(at), 'products.view'],
    ['price', () => PricePage(at), 'products.view'],
    ['check', () => CheckPage(at), 'products.view'],
    ['lists', () => ListsPage(), 'lists.manage'],
  ] as const)('%s checks permission and reads nothing when refused', async (_name, page, action) => {
    m.openAdminPage.mockResolvedValue({ allowed: false, viewer: null });
    render(await page());
    expect(m.openAdminPage).toHaveBeenCalledWith(action);
    expect(screen.getByRole('heading', { level: 1, name: 'You cannot open this page' })).toBeInTheDocument();
    for (const read of [m.getProduct, m.listProducts, m.listLists, m.listCategories, m.getLowStockLimit]) {
      expect(read).not.toHaveBeenCalled();
    }
  });

  it('answers an unknown product with not found', async () => {
    m.getProduct.mockResolvedValue({ ok: false, reason: 'not_found', message: 'This could not be found.' });
    await expect(DetailsPage(at)).rejects.toThrow('NOT FOUND');
  });

  it('lists products with their code, state and warnings, and searches with a filter', async () => {
    m.listProducts.mockResolvedValue({
      ok: true,
      products: [{ id: 'p1', code: 'K-1', name: 'Kada', categoryName: 'Rings', state: 'draft', tracking: 'piece', method: 'calculator', waitingPrice: true, lowStock: true }],
    });
    await list({ search: 'ka', filter: 'low_stock' });
    expect(m.listProducts).toHaveBeenCalledWith(expect.anything(), { search: 'ka', filter: 'low_stock' });
    const card = within(screen.getByRole('listitem', { name: /Kada/ }));
    expect(card.getByRole('link', { name: 'Kada' })).toHaveAttribute('href', '/admin/products/p1');
    for (const words of ['K-1', 'Rings', 'Draft', 'Waiting for a price', 'Low stock']) expect(card.getByText(words)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Low stock' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByLabelText('Search by name or code')).toHaveValue('ka');
    expect(screen.getByRole('link', { name: 'Add a product' })).toBeInTheDocument();
  });

  it('says on Lists which products the low-stock limit can show', async () => {
    render(await ListsPage());
    expect(screen.getByLabelText('Overall low-stock limit')).toHaveAccessibleDescription(
      /A product kept by piece shows only once it has had a piece\. An archived product never shows\./,
    );
  });

  it('ignores a filter it does not know', async () => {
    await list({ filter: 'everything' });
    expect(m.listProducts).toHaveBeenCalledWith(expect.anything(), {});
    expect(screen.getByText(/No products/)).toBeInTheDocument();
  });

  it('shows the four steps, each openable, and the generated label', async () => {
    render(await DetailsPage(at));
    const steps = within(screen.getByRole('navigation', { name: 'Product steps' })).getAllByRole('link');
    expect(steps.map((link) => link.getAttribute('href'))).toEqual([
      '/admin/products/p1',
      '/admin/products/p1/sizes',
      '/admin/products/p1/price',
      '/admin/products/p1/check',
    ]);
    expect(steps[0]).toHaveAttribute('aria-current', 'step');
    expect(screen.getByTestId('composition')).toHaveTextContent(generateCompositionLabel(silver));
  });

  it.each([
    ['archived', 'owner'],
    ['published', 'catalog_editor'],
  ] as const)('shows the details of a product that is %s to %s read-only', async (state, role) => {
    as(role);
    found({ state });
    render(await DetailsPage(at));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByText(generateCompositionLabel(silver))).toBeInTheDocument();
  });

  it('offers only restore and copy on an archived product', async () => {
    found({ state: 'archived' });
    render(await SizesPage(at));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Sign out', 'Copy this product', 'Restore']);
  });

  it('lets a Catalog Editor restock a published product but not change its sizes', async () => {
    as('catalog_editor');
    found({ state: 'published' });
    render(await SizesPage(at));
    expect(screen.getByRole('button', { name: 'Add pieces' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Withdraw K-1-1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save sizes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save weight/ })).not.toBeInTheDocument();
  });

  it('asks for sizes before pieces', async () => {
    found({ sizes: [], pieces: [] });
    render(await SizesPage(at));
    expect(screen.queryByRole('button', { name: 'Add pieces' })).not.toBeInTheDocument();
    expect(screen.getByText(/Save at least one size first/)).toBeInTheDocument();
  });

  it('shows the suggestion line by line, with a button to save for the Owner', async () => {
    render(await PricePage(at));
    expect(screen.getByText(/Design charge: ₹300 \(Fixed charge of ₹300\)/)).toBeInTheDocument();
    expect(screen.getByText(/Suggested price before GST: ₹1,300/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save price for K-1-1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save charges' })).toBeInTheDocument();
    expect(m.suggestPrices).toHaveBeenCalledTimes(1);
    // A calculator product tracked by piece is priced piece by piece.
    expect(screen.queryByRole('button', { name: /price for Size 12/ })).not.toBeInTheDocument();
  });

  it('shows an Editor prices read-only, asking for no suggestion', async () => {
    as('catalog_editor');
    found({ pieces: [{ ...product.pieces[0]!, price: priced, state: 'available' }], pendingPriceRequests: [waiting] });
    render(await PricePage(at));
    expect(screen.queryByLabelText(/in rupees, before GST/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /price for/i })).not.toBeInTheDocument();
    expect(screen.getAllByText(/₹1,300/).length).toBeGreaterThan(0);
    expect(screen.getByText(/is waiting for the Owner/)).toBeInTheDocument();
    expect(m.suggestPrices).not.toHaveBeenCalled();
    expect(m.listPendingRequests).not.toHaveBeenCalled();
  });

  it.each([
    [false, /is waiting for the Owner/],
    [true, /out of date/],
  ])('tells a Manager about a waiting price (out of date: %s)', async (stale, words) => {
    as('manager');
    found({ pendingPriceRequests: [waiting] });
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [{ id: 'r1', stale }] });
    render(await PricePage(at));
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send price for K-1-1 for approval' })).toBeInTheDocument();
  });

  it('says an unreadable waiting price is out of date', async () => {
    found({ pendingPriceRequests: [{ ...waiting, price: null }] });
    render(await PricePage(at));
    expect(screen.getByText(/cannot be read.*out of date/)).toBeInTheDocument();
  });

  it('lists what is missing and says shoppers see nothing yet', async () => {
    render(await CheckPage(at));
    expect(screen.getByText('Add a description (step 1).')).toBeInTheDocument();
    expect(screen.getByText(/Publishing arrives with photos/)).toBeInTheDocument();
    expect(screen.getByText(/Shoppers will not see it until stage 4/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Publish/ })).not.toBeInTheDocument();
  });

  it('offers a Catalog Editor copy but not archive', async () => {
    as('catalog_editor');
    render(await CheckPage(at));
    expect(screen.getByRole('button', { name: 'Copy this product' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
  });

  it('puts size lists, occasions, styles and the low-stock limit on the Lists page', async () => {
    as('manager');
    render(await ListsPage());
    expect(screen.getByRole('button', { name: 'Save Ring sizes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add occasion' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save Temple' })).toBeInTheDocument();
    expect(screen.getByLabelText('Overall low-stock limit')).toHaveValue('1');
  });

  it('says to add a shop category when there is none to choose', async () => {
    m.listShopCategories.mockResolvedValue({ ok: true, categories: [] });
    render(await NewProductPage());
    expect(screen.getByText(/no shop categories/i)).toBeInTheDocument();
  });
});

describe('what a Catalog Editor sees where a price is saved', () => {
  const counted = {
    tracking: 'count' as const,
    sizes: [{ ...product.sizes[0]!, weightCentigrams: 1000, price: priced }],
    pieces: [],
  };

  beforeEach(() => as('catalog_editor'));

  it('shows charges read-only, for the product and for a piece with its own', async () => {
    found({ pieces: [{ ...product.pieces[0]!, lineOverrides: [{ kind: 'change', id: 'design', value: 100 }] }] });
    render(await PricePage(at));
    expect(screen.queryByRole('button', { name: /Save charges/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByText(/Design charge: ₹300 fixed amount/)).toBeInTheDocument();
    expect(screen.getByText(/Design charge: ₹1 fixed amount/)).toBeInTheDocument();
  });

  it('keeps a priced size ticked with its weight, with no way to change either', async () => {
    found(counted);
    const { container } = render(await SizesPage(at));
    expect(screen.queryByLabelText('Size 12')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Weight of Size 12 (grams)')).not.toBeInTheDocument();
    expect(screen.getByText(/Size 12 has a saved price/)).toBeInTheDocument();
    expect(container.querySelector('[name="size-v12"]')).toHaveAttribute('value', 'yes');
    expect(container.querySelector('[name="weight-v12"]')).toHaveAttribute('value', '10');
    expect(screen.getByLabelText('Size 14')).toBeInTheDocument();
  });

  it('offers no weight change for a priced piece', async () => {
    found({ pieces: [{ ...product.pieces[0]!, price: priced, state: 'available' }] });
    render(await SizesPage(at));
    expect(screen.queryByRole('button', { name: 'Save weight of K-1-1' })).not.toBeInTheDocument();
    expect(screen.getByText(/Only the Owner or a Manager can change the weight/)).toBeInTheDocument();
  });

  it.each([
    ['of the product', { lineOverrides: [{ kind: 'remove' as const, id: 'design' }], pieces: [] }],
    ['of a piece', { pieces: [{ ...product.pieces[0]!, lineOverrides: [{ kind: 'remove' as const, id: 'design' }] }] }],
  ])('fixes the silver category while there are charge changes %s', async (_name, over) => {
    found(over);
    render(await DetailsPage(at));
    expect(screen.queryByLabelText('Silver category')).not.toBeInTheDocument();
    expect(screen.getByText(/Only the Owner or a Manager can change the silver category/)).toBeInTheDocument();
  });

  it('lets an Owner change all of it', async () => {
    as('owner');
    found({ ...counted, lineOverrides: [{ kind: 'remove', id: 'design' }] });
    render(await SizesPage(at));
    expect(screen.getByLabelText('Weight of Size 12 (grams)')).toBeInTheDocument();
    cleanup();
    render(await DetailsPage(at));
    expect(screen.getByLabelText('Silver category')).toBeInTheDocument();
  });
});

describe('practising from the price step', () => {
  it.each(['owner', 'manager', 'catalog_editor'] as const)('offers a %s "Try in playground"', async (role) => {
    as(role);
    render(await PricePage(at));
    expect(screen.getByRole('button', { name: 'Try in playground' })).toBeInTheDocument();
  });

  it('is left out when what it would copy cannot be read', async () => {
    m.listShopCategories.mockResolvedValue({ ok: false, message: 'Not now.' });
    render(await PricePage(at));
    expect(screen.queryByRole('button', { name: 'Try in playground' })).not.toBeInTheDocument();
  });
});
