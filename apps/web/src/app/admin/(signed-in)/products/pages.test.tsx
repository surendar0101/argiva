import { generateCompositionLabel } from '@argiva/domain';
import { cleanup, render as draw, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { choices, product, silver } from '../../../../components/admin/products/fixtures';
import ListsPage from '../lists/page';
import CheckPage from './[id]/check/page';
import DetailsPage from './[id]/page';
import PhotosPage from './[id]/photos/page';
import PricePage from './[id]/price/page';
import SizesPage from './[id]/sizes/page';
import NewProductPage from './new/page';
import ProductsPage from './page';
import { AdminFrame } from '../../../../components/admin/frame/admin-frame';

/** A signed-in page inside the frame that holds it: here without a menu, so with `main` and Sign out only. */
const render = (ui: ReactNode) => draw(<AdminFrame viewer={null}>{ui}</AdminFrame>);

const m = vi.hoisted(() => ({
  openAdminPage: vi.fn(),
  getProduct: vi.fn(),
  listProducts: vi.fn(),
  listShopCategories: vi.fn(),
  listCategories: vi.fn(),
  listLists: vi.fn(),
  listPendingRequests: vi.fn(),
  suggestPrices: vi.fn(),
  listOffers: vi.fn(),
  getLowStockLimit: vi.fn(),
  photoStorage: vi.fn(),
}));
vi.mock('../../../../server/admin/open-admin', () => ({ openAdminPage: m.openAdminPage }));
vi.mock('../../../../server/admin/product-reads', () => ({
  getProduct: m.getProduct,
  listProducts: m.listProducts,
  listShopCategories: m.listShopCategories,
}));
vi.mock('../../../../server/admin/categories', () => ({ listCategories: m.listCategories }));
vi.mock('../../../../server/admin/lists', () => ({ listLists: m.listLists }));
vi.mock('../../../../server/admin/change-requests', () => ({ listPendingRequests: m.listPendingRequests }));
vi.mock('../../../../server/admin/prices', () => ({ suggestPrices: m.suggestPrices }));
vi.mock('../../../../server/admin/offers', () => ({ listOffers: m.listOffers }));
vi.mock('../../../../server/admin/stock', () => ({ getLowStockLimit: m.getLowStockLimit }));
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
  saveOfferAction: vi.fn(),
}));
vi.mock('../lists/actions', () => ({ saveSizeListAction: vi.fn(), saveTagAction: vi.fn(), saveLowStockLimitAction: vi.fn() }));
vi.mock('../../actions', () => ({ signOutAction: vi.fn() }));
vi.mock('../../../../server/storage', () => ({ photoStorage: m.photoStorage }));
vi.mock('./photo-actions', () => ({
  requestPhotoUploadAction: vi.fn(),
  finishPhotoUploadAction: vi.fn(),
  cancelPhotoUploadAction: vi.fn(),
  reorderPhotosAction: vi.fn(),
  removePhotoAction: vi.fn(),
  savePhotoAltAction: vi.fn(),
}));
vi.mock('./publish-actions', () => ({ publishProductAction: vi.fn(), unpublishProductAction: vi.fn() }));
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
  m.photoStorage.mockReturnValue({});
  m.listProducts.mockResolvedValue({ ok: true, products: [] });
  m.listShopCategories.mockResolvedValue({ ok: true, categories: choices.categories });
  m.listCategories.mockResolvedValue({ ok: true, categories: [silver] });
  m.listLists.mockResolvedValue({ ok: true, sizeLists: choices.sizeLists, occasions: choices.occasions, styles: choices.styles });
  m.listPendingRequests.mockResolvedValue({ ok: true, requests: [] });
  m.getLowStockLimit.mockResolvedValue({ ok: true, limit: 1 });
  m.listOffers.mockResolvedValue({
    ok: true,
    today: '2026-12-15',
    product: { version: 0, offer: null },
    sizes: { z12: { version: 0, offer: null } },
    pieces: { x1: { version: 0, offer: null } },
    waiting: {},
  });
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
    ['photos', () => PhotosPage(at), 'products.view'],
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

  it('reads the silver categories once for the price page', async () => {
    render(await PricePage(at));
    expect(m.listCategories).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the lists', 'listLists', 0],
    ['the silver categories', 'listCategories', 1],
  ] as const)('says the silver category is missing from the price page only if it is, when %s could not be read', async (_name, read, messages) => {
    found({ method: 'calculator', silverCategoryId: silver.id });
    m[read].mockResolvedValue({ ok: false, reason: 'unavailable', message: 'Something went wrong.' });
    render(await PricePage(at));
    expect(screen.queryAllByText(/The silver category could not be loaded\./)).toHaveLength(messages);
  });

  it('answers an unknown product with not found', async () => {
    m.getProduct.mockResolvedValue({ ok: false, reason: 'not_found', message: 'This could not be found.' });
    await expect(DetailsPage(at)).rejects.toThrow('NOT FOUND');
  });

  it('lists products with their code, state and warnings, and searches with a filter', async () => {
    m.listProducts.mockResolvedValue({
      ok: true,
      products: [{ id: 'p1', code: 'K-1', name: 'Kada', categoryName: 'Rings', state: 'draft', tracking: 'piece', method: 'calculator', waitingPrice: true, lowStock: true, onOffer: true }],
    });
    await list({ search: 'ka', filter: 'low_stock' });
    expect(m.listProducts).toHaveBeenCalledWith(expect.anything(), { search: 'ka', filter: 'low_stock' });
    const card = within(screen.getByRole('listitem', { name: /Kada/ }));
    expect(card.getByRole('link', { name: 'Kada' })).toHaveAttribute('href', '/admin/products/p1');
    for (const words of ['K-1', 'Rings', 'Draft', 'Waiting for a price', 'Low stock', 'On offer']) expect(card.getByText(words)).toBeInTheDocument();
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

  it('shows the five steps, each openable, and the generated label', async () => {
    render(await DetailsPage(at));
    const steps = within(screen.getByRole('navigation', { name: 'Product steps' })).getAllByRole('link');
    expect(steps.map((link) => link.getAttribute('href'))).toEqual([
      '/admin/products/p1',
      '/admin/products/p1/photos',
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
    expect(screen.getAllByRole('button').map((button) => button.textContent).filter((name) => !name?.startsWith('More'))).toEqual(['Sign out', 'Copy this product', 'Restore']);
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

  it('shows the offers of the product, with a form to add one for the Owner', async () => {
    found({ pieces: [{ ...product.pieces[0]!, price: priced, state: 'available' }] });
    render(await PricePage(at));
    expect(m.listOffers).toHaveBeenCalledWith(expect.objectContaining({ role: 'owner' }), 'p1');
    expect(screen.getByRole('heading', { name: 'Offer for the whole product' })).toBeInTheDocument();
    expect(screen.getAllByText(/Shoppers see an offer while it runs/)).toHaveLength(1);
    expect(within(screen.getByRole('listitem', { name: 'K-1-1' })).getByText('Add an offer')).toBeInTheDocument();
  });

  it('shows an Editor the offers, and gives no way to change them', async () => {
    as('catalog_editor');
    found({ pieces: [{ ...product.pieces[0]!, price: priced, state: 'available' }] });
    m.listOffers.mockResolvedValue({
      ok: true,
      today: '2026-12-15',
      product: { version: 1, offer: { percentBasisPoints: 1000, startsOn: null, endsOn: null } },
      sizes: {},
      pieces: { x1: { version: 0, offer: null } },
      waiting: {},
    });
    render(await PricePage(at));
    expect(screen.getByText(/Offer: 10% off/)).toBeInTheDocument();
    expect(screen.queryByText('Add an offer')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /offer/i })).not.toBeInTheDocument();
  });

  it('says so when the offers could not be read, and still shows the prices', async () => {
    m.listOffers.mockResolvedValue({ ok: false, reason: 'unavailable', message: 'Something went wrong.' });
    render(await PricePage(at));
    expect(screen.getByText(/The offers could not be read\./)).toBeInTheDocument();
    expect(screen.queryByText('Add an offer')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save price for K-1-1' })).toBeInTheDocument();
  });

  it('shows an Editor prices read-only, asking for no suggestion', async () => {
    as('catalog_editor');
    found({ pieces: [{ ...product.pieces[0]!, price: priced, state: 'available' }], pendingPriceRequests: [waiting] });
    render(await PricePage(at));
    expect(screen.queryByLabelText(/in rupees, before GST/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /price for/i })).not.toBeInTheDocument();
    expect(screen.getAllByText(/₹1,300/).length).toBeGreaterThan(0);
    // Even if the read handed one over, the screen holds it back.
    expect(screen.queryByText(/is waiting for the Owner/)).not.toBeInTheDocument();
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

  it('sends an Owner to Today to decide a waiting price', async () => {
    as('owner');
    found({ pendingPriceRequests: [waiting] });
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [{ id: 'r1', stale: false }] });
    render(await PricePage(at));
    expect(screen.getByRole('link', { name: 'Approve or reject it on Today' })).toHaveAttribute('href', '/admin');
  });

  it('says an unreadable waiting price is out of date', async () => {
    found({ pendingPriceRequests: [{ ...waiting, price: null }] });
    render(await PricePage(at));
    expect(screen.getByText(/cannot be read.*out of date/)).toBeInTheDocument();
  });

  it('lists what is missing, offers no Publish yet and says shoppers see nothing', async () => {
    render(await CheckPage(at));
    expect(screen.getByRole('heading', { name: 'Still missing before publishing' })).toBeInTheDocument();
    expect(screen.getByText('Add a description (step 1).')).toBeInTheDocument();
    expect(screen.getByText(/Add at least one product photo \(step 2\)/)).toBeInTheDocument();
    expect(screen.getByText(/Once published, it appears in the shop/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /publish/i })).not.toBeInTheDocument();
    expect(screen.getByText('The Publish button appears here when nothing is missing.')).toBeInTheDocument();
  });

  const complete = {
    description: 'A kada',
    careInstructions: 'Wipe',
    photos: [{ id: 'a', pieceId: null, alt: 'Kada', src: '/admin/photo-files/photos/p1/a/400.webp', width: 400, height: 300 }],
    pieces: [{ ...product.pieces[0]!, price: priced, state: 'available' as const }],
  };

  it.each([
    ['draft', 'Publish', 'Ready to publish'],
    ['published', 'Unpublish', 'Published'],
  ] as const)('offers the Owner and a Manager the right button on a %s product', async (state, button, title) => {
    as('manager');
    found({ ...complete, state });
    render(await CheckPage(at));
    expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: button })).toBeInTheDocument();
    expect(screen.getByText('Product photos: 1.')).toBeInTheDocument();
    expect(screen.getByText(/Once published, it appears in the shop/)).toBeInTheDocument();
  });

  it('tells an archived product’s check step to restore it, listing nothing missing', async () => {
    found({ state: 'archived' });
    render(await CheckPage(at));
    expect(screen.getByText('Restore this product before publishing it.')).toBeInTheDocument();
    expect(screen.queryByText('Add a description (step 1).')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Still missing|Ready to publish/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /publish/i })).not.toBeInTheDocument();
  });

  it('gives a Catalog Editor no way to publish', async () => {
    as('catalog_editor');
    found(complete);
    render(await CheckPage(at));
    expect(screen.queryByRole('button', { name: /publish/i })).not.toBeInTheDocument();
    expect(screen.getByText('Only the Owner or a Manager can publish or unpublish.')).toBeInTheDocument();
  });

  it('shows an Editor the photos of a published product read-only', async () => {
    as('catalog_editor');
    found({ ...complete, state: 'published' });
    render(await PhotosPage(at));
    expect(screen.getByRole('img', { name: 'Kada' })).toHaveAttribute('src', complete.photos[0]!.src);
    expect(screen.getByText(/Only the Owner and Managers can change its photos/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Add photos|Replace|Description of/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button').map((button) => button.textContent).filter((name) => !name?.startsWith('More'))).toEqual(['Sign out']);
  });

  it('says why uploading is off', async () => {
    m.photoStorage.mockReturnValue(null);
    found(complete);
    render(await PhotosPage(at));
    expect(screen.getByText(/Photo uploads are switched off/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Kada' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Add photos')).not.toBeInTheDocument();
  });

  it('shows the main photo and the published state in the list, and filters by it', async () => {
    m.listProducts.mockResolvedValue({
      ok: true,
      products: [{ id: 'p1', code: 'K-1', name: 'Kada', categoryName: 'Rings', state: 'published', tracking: 'piece', method: 'calculator', waitingPrice: false, lowStock: false, photo: complete.photos[0] }],
    });
    const { container } = await list({ filter: 'published' });
    expect(m.listProducts).toHaveBeenCalledWith(expect.anything(), { filter: 'published' });
    const card = within(screen.getByRole('listitem', { name: /Kada/ }));
    expect(card.getByText('Published')).toBeInTheDocument();
    const image = container.querySelector('img')!;
    expect(image).toHaveAttribute('src', complete.photos[0]!.src);
    expect(image).toHaveAttribute('width', '400');
    expect(image).toHaveAttribute('height', '300');
    // Beside the name, so it is not read out again.
    expect(image).toHaveAttribute('alt', '');
    expect(screen.getByRole('link', { name: 'Published' })).toHaveAttribute('aria-current', 'true');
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

  it('offers no weight change for a priced piece-rate piece', async () => {
    found({ method: 'piece_rate', silverCategoryId: null, pieces: [{ ...product.pieces[0]!, price: priced, state: 'available' }] });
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

describe.each(['manager', 'catalog_editor'] as const)('what a %s sees where a calculator price is saved', (role) => {
  const calculatorPrice = { ...priced, input: { ...priced.input, method: 'calculator' as const, ratePaisePerGram: 10000, lines: [] } };
  const own = [{ kind: 'change' as const, id: 'design', value: 100 }];
  const pricedPiece = { ...product.pieces[0]!, price: calculatorPrice, state: 'available' as const, lineOverrides: own };

  beforeEach(() => as(role));

  it('keeps a priced size ticked with its weight, saying to ask the Owner', async () => {
    found({ tracking: 'count', sizes: [{ ...product.sizes[0]!, weightCentigrams: 1000, price: calculatorPrice }], pieces: [] });
    const { container } = render(await SizesPage(at));
    expect(screen.queryByLabelText('Size 12')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Weight of Size 12 (grams)')).not.toBeInTheDocument();
    expect(
      screen.getByText('Size 12 has a saved price and weighs 10 g. Only the Owner can remove it or change its weight. Ask the Owner to make this change.'),
    ).toBeInTheDocument();
    expect(container.querySelector('[name="weight-v12"]')).toHaveAttribute('value', '10');
  });

  it('offers no weight change for a priced piece, saying to ask the Owner', async () => {
    found({ pieces: [pricedPiece] });
    render(await SizesPage(at));
    expect(screen.queryByRole('button', { name: 'Save weight of K-1-1' })).not.toBeInTheDocument();
    expect(
      screen.getByText('This piece has a saved price, so only the Owner can change its weight. Ask the Owner to make this change.'),
    ).toBeInTheDocument();
  });

  it('shows the charges of a priced piece read-only', async () => {
    found({ pieces: [pricedPiece] });
    render(await PricePage(at));
    expect(screen.queryByRole('button', { name: 'Save charges for K-1-1' })).not.toBeInTheDocument();
    expect(screen.queryByText('Charges for K-1-1 only')).not.toBeInTheDocument();
    expect(screen.getByText(/Design charge: ₹1 fixed amount/)).toBeInTheDocument();
  });
});

describe('a Manager where a calculator price is saved', () => {
  const calculatorPrice = { ...priced, input: { ...priced.input, method: 'calculator' as const, ratePaisePerGram: 10000, lines: [] } };
  const pricedPiece = { ...product.pieces[0]!, price: calculatorPrice, state: 'available' as const };

  beforeEach(() => as('manager'));

  it('says why the charges of a priced piece cannot change, and still sends a new price', async () => {
    found({ pieces: [pricedPiece] });
    render(await PricePage(at));
    expect(
      screen.getByText('This piece has a saved price, so only the Owner can change its charges. Ask the Owner to make this change.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /price for K-1-1/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save charges' })).toBeInTheDocument();
  });

  it('may change the weight of a priced piece-rate piece, which keeps its price', async () => {
    found({ method: 'piece_rate', silverCategoryId: null, pieces: [{ ...pricedPiece, price: priced }] });
    render(await SizesPage(at));
    expect(screen.getByRole('button', { name: 'Save weight of K-1-1' })).toBeInTheDocument();
  });

  it('may change an unpriced piece, with a price waiting for it', async () => {
    found({ pendingPriceRequests: [waiting] });
    render(await SizesPage(at));
    expect(screen.getByRole('button', { name: 'Save weight of K-1-1' })).toBeInTheDocument();
    cleanup();
    render(await PricePage(at));
    expect(screen.getByRole('button', { name: 'Save charges for K-1-1' })).toBeInTheDocument();
  });

  it('is read-only for nothing the Owner may do', async () => {
    as('owner');
    found({ pieces: [pricedPiece] });
    render(await SizesPage(at));
    expect(screen.getByRole('button', { name: 'Save weight of K-1-1' })).toBeInTheDocument();
    cleanup();
    render(await PricePage(at));
    expect(screen.getByRole('button', { name: 'Save charges for K-1-1' })).toBeInTheDocument();
  });
});

describe('practising from the price step', () => {
  it.each(['owner', 'manager', 'catalog_editor'] as const)('offers a %s "Try in Practice"', async (role) => {
    as(role);
    render(await PricePage(at));
    expect(screen.getByRole('button', { name: 'Try in Practice' })).toBeInTheDocument();
  });

  it('is left out when what it would copy cannot be read', async () => {
    m.listShopCategories.mockResolvedValue({ ok: false, message: 'Not now.' });
    render(await PricePage(at));
    expect(screen.queryByRole('button', { name: 'Try in Practice' })).not.toBeInTheDocument();
  });
});
