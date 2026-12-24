// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveLowStockLimitAction, saveSizeListAction, saveTagAction } from '../lists/actions';
import {
  addPiecesAction,
  archiveProductAction,
  copyProductAction,
  movePieceAction,
  restoreProductAction,
  saveFieldAction,
  undoArchiveAction,
  saveChargesAction,
  saveDetailsAction,
  saveOfferAction,
  savePieceChargesAction,
  savePieceWeightAction,
  savePriceAction,
  saveSizesAction,
  setQuantityAction,
  suggestCodeAction,
} from './actions';

const m = vi.hoisted(() => ({
  openAdminAction: vi.fn(),
  openAdminSave: vi.fn(),
  saveProductField: vi.fn(),
  undoArchive: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  copyProduct: vi.fn(),
  archiveProduct: vi.fn(),
  restoreProduct: vi.fn(),
  suggestProductCode: vi.fn(),
  getProduct: vi.fn(),
  saveSizes: vi.fn(),
  setQuantity: vi.fn(),
  saveLowStockLimit: vi.fn(),
  addPieces: vi.fn(),
  movePiece: vi.fn(),
  updatePiece: vi.fn(),
  savePrice: vi.fn(),
  saveOffer: vi.fn(),
  saveSizeList: vi.fn(),
  saveTag: vi.fn(),
}));
vi.mock('../../../../server/admin/open-admin', () => ({ openAdminAction: m.openAdminAction, openAdminSave: m.openAdminSave }));
vi.mock('../../../../server/admin/product-fields', () => ({ saveProductField: m.saveProductField }));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: m.redirect }));
vi.mock('../../../../server/admin/products', () => ({
  createProduct: m.createProduct,
  updateProduct: m.updateProduct,
  copyProduct: m.copyProduct,
  archiveProduct: m.archiveProduct,
  restoreProduct: m.restoreProduct,
  undoArchive: m.undoArchive,
  suggestProductCode: m.suggestProductCode,
}));
vi.mock('../../../../server/admin/product-reads', () => ({ getProduct: m.getProduct }));
vi.mock('../../../../server/admin/stock', () => ({
  saveSizes: m.saveSizes,
  setQuantity: m.setQuantity,
  saveLowStockLimit: m.saveLowStockLimit,
}));
vi.mock('../../../../server/admin/pieces', () => ({ addPieces: m.addPieces, movePiece: m.movePiece, updatePiece: m.updatePiece }));
vi.mock('../../../../server/admin/prices', () => ({ savePrice: m.savePrice }));
vi.mock('../../../../server/admin/offers', () => ({ saveOffer: m.saveOffer }));
vi.mock('../../../../server/admin/lists', () => ({ saveSizeList: m.saveSizeList, saveTag: m.saveTag }));

const viewer = { id: 'u1', name: 'Asha', email: 'asha@example.test', role: 'owner' as const };
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const target = { id: 'p1', expectedVersion: '2' };
const details = (over: Record<string, string> = {}) =>
  form({ name: 'Toe ring', code: 'TR-1', categoryId: 'c1', tracking: 'count', method: 'piece_rate', purity: '92.5', finish: 'plain', ...over });
const product = {
  id: 'p1',
  version: 2,
  method: 'calculator',
  silverCategoryId: 's1',
  name: 'Kada',
  lineOverrides: [{ kind: 'remove', id: 'design' }],
};

const cases = [
  ['saveDetailsAction', () => saveDetailsAction(details()), 'products.edit'],
  ['suggestCodeAction', () => suggestCodeAction('c1'), 'products.edit'],
  ['saveSizesAction', () => saveSizesAction(form({ productId: 'p1', expectedVersion: '1' })), 'products.edit'],
  ['setQuantityAction', () => setQuantityAction(form({ sizeId: 's', expectedVersion: '1', quantity: '2' })), 'stock.edit'],
  ['addPiecesAction', () => addPiecesAction(form({ productId: 'p1', expectedVersion: '1', sizeId: 's', weights: '2' })), 'stock.edit'],
  ['movePieceAction', () => movePieceAction(form({ pieceId: 'x', expectedVersion: '1', to: 'sold' })), 'stock.edit'],
  ['savePieceWeightAction', () => savePieceWeightAction(form({ pieceId: 'x', expectedVersion: '1', weight: '2' })), 'products.edit'],
  // Charges are the Owner's and Managers', as prices are.
  ['savePieceChargesAction', () => savePieceChargesAction(form({ pieceId: 'x', expectedVersion: '1' })), 'products.price'],
  ['saveChargesAction', () => saveChargesAction(form({ productId: 'p1', expectedVersion: '2' })), 'products.price'],
  ['savePriceAction', () => savePriceAction(form({ targetType: 'size', targetId: 's', expectedVersion: '1', price: '10' })), 'products.price'],
  ['saveOfferAction', () => saveOfferAction(form({ targetType: 'size', targetId: 's', expectedVersion: '0', value: '10' })), 'products.price'],
  ['copyProductAction', () => copyProductAction(form(target)), 'products.edit'],
  ['archiveProductAction', () => archiveProductAction(form(target)), 'products.manage'],
  ['restoreProductAction', () => restoreProductAction(form(target)), 'products.manage'],
  ['undoArchiveAction', () => undoArchiveAction(form(target)), 'products.manage'],
  ['saveSizeListAction', () => saveSizeListAction(form({ name: 'Ring' })), 'lists.manage'],
  ['saveTagAction', () => saveTagAction(form({ kind: 'style', name: 'Temple' })), 'lists.manage'],
  ['saveLowStockLimitAction', () => saveLowStockLimitAction(form({ limit: '2' })), 'lists.manage'],
] as const;

const services = () =>
  Object.entries(m)
    .filter(([name]) => !['openAdminAction', 'revalidatePath', 'redirect'].includes(name))
    .map(([, service]) => service);

beforeEach(() => {
  vi.resetAllMocks();
  m.openAdminAction.mockResolvedValue({ allowed: true, viewer });
  for (const service of services()) service.mockResolvedValue({ ok: true, version: 3, id: 'new', codes: ['K-1'], state: 'sold' });
  m.getProduct.mockResolvedValue({ ok: true, product });
});

describe('product and list actions', () => {
  it.each(cases)('%s refuses a wrong role and does nothing', async (_name, run, action) => {
    m.openAdminAction.mockResolvedValue({ allowed: false, message: 'Your role does not allow this.' });
    expect(await run()).toEqual({ status: 'error', message: 'Your role does not allow this.' });
    expect(m.openAdminAction).toHaveBeenCalledWith(action);
    for (const service of services()) expect(service).not.toHaveBeenCalled();
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });

  it.each(cases)('%s lets the guard’s redirect through', async (_name, run) => {
    m.openAdminAction.mockRejectedValue(new Error('REDIRECT /admin/code'));
    await expect(run()).rejects.toThrow('REDIRECT /admin/code');
    for (const service of services()) expect(service).not.toHaveBeenCalled();
  });
});

describe('saving details', () => {
  it('creates a draft and moves on to photos', async () => {
    await saveDetailsAction(details());
    expect(m.createProduct).toHaveBeenCalledWith(viewer, expect.objectContaining({ name: 'Toe ring' }));
    expect(m.redirect).toHaveBeenCalledWith('/admin/products/new/photos');
  });

  it('keeps the charge changes while the silver category stays, and drops them when it changes', async () => {
    const kada = (silver: string) => details({ ...target, method: 'calculator', silverCategoryId: silver });
    expect(await saveDetailsAction(kada('s1'))).toMatchObject({ status: 'saved', target: { id: 'new', version: 3 } });
    expect(m.updateProduct).toHaveBeenLastCalledWith(viewer, expect.objectContaining({ lineOverrides: product.lineOverrides, expectedVersion: 2 }));
    await saveDetailsAction(kada('s2'));
    expect(m.updateProduct).toHaveBeenLastCalledWith(viewer, expect.objectContaining({ lineOverrides: [] }));
    expect(m.redirect).not.toHaveBeenCalled();
  });

  it('puts a refusal at its box without redrawing', async () => {
    m.createProduct.mockResolvedValue({ ok: false, reason: 'duplicate_code', message: 'This product code is already used.' });
    expect(await saveDetailsAction(details())).toEqual({ status: 'error', field: 'code', message: 'This product code is already used.' });
    expect(m.revalidatePath).not.toHaveBeenCalled();
    expect(m.redirect).not.toHaveBeenCalled();
  });
});

describe('saving charges for the product', () => {
  it('changes only the charges, from the version on screen', async () => {
    await saveChargesAction(form({ productId: 'p1', expectedVersion: '2', baseId: 'design', 'mode-design': 'keep' }));
    expect(m.updateProduct).toHaveBeenCalledWith(viewer, expect.objectContaining({ id: 'p1', name: 'Kada', expectedVersion: 2, lineOverrides: [] }));
  });
});

describe('pieces and prices', () => {
  it('names a bad weight without calling the service', async () => {
    const data = form({ productId: 'p1', expectedVersion: '1', sizeId: 's', weights: '2.5\nabc' });
    expect(await addPiecesAction(data)).toMatchObject({ field: 'weights', message: expect.stringMatching(/^"abc".*dot/) as string });
    expect(m.addPieces).not.toHaveBeenCalled();
  });

  it('says which pieces were added', async () => {
    expect(await addPiecesAction(form({ productId: 'p1', expectedVersion: '1', sizeId: 's', weights: '2' }))).toEqual({
      status: 'saved',
      message: 'Added 1 piece: K-1.',
    });
  });

  it('sends rupees as paise and says a Manager’s price went for approval', async () => {
    m.savePrice.mockResolvedValue({ ok: true, status: 'requested', requestId: 'r' });
    expect(await savePriceAction(form({ targetType: 'piece', targetId: 'x', expectedVersion: '1', price: '12.5' }))).toMatchObject({
      status: 'saved',
      message: expect.stringMatching(/^Sent for approval/) as string,
    });
    expect(m.savePrice).toHaveBeenCalledWith(viewer, { target: { type: 'piece', id: 'x' }, expectedVersion: 1, typedPricePaise: 1250 });
  });

  it('shows a price that cannot be worked out beside the price box', async () => {
    m.savePrice.mockResolvedValue({ ok: false, reason: 'no_price', message: 'Add the weight to get a price.' });
    expect(await savePriceAction(form({ targetType: 'size', targetId: 's', expectedVersion: '1', price: '' }))).toEqual({
      status: 'error',
      field: 'price',
      message: 'Add the weight to get a price.',
    });
  });

  it('copies into a new draft and opens it', async () => {
    await copyProductAction(form({ ...target, token: 't1' }));
    expect(m.copyProduct).toHaveBeenCalledWith(viewer, 'p1', 't1');
    expect(m.redirect).toHaveBeenCalledWith('/admin/products/new');
  });
});

describe('offers', () => {
  const offer = { targetType: 'size', targetId: 's1', expectedVersion: '0', value: '700.50', startsOn: '2026-12-20', endsOn: '' };

  it('sends rupees as paise with the dates, and says it applies', async () => {
    m.saveOffer.mockResolvedValue({ ok: true, status: 'applied', id: 's1', version: 1 });
    expect(await saveOfferAction(form(offer))).toEqual({ status: 'saved', message: 'Saved. The change applies now.', target: { id: 's1', version: 1 } });
    expect(m.saveOffer).toHaveBeenCalledWith(viewer, {
      target: { type: 'size', id: 's1' },
      expectedVersion: 0,
      offer: { priceBeforeGstPaise: 70050, startsOn: '2026-12-20', endsOn: null },
    });
    expect(m.revalidatePath).toHaveBeenCalled();
  });

  it('sends a removal, and says a Manager’s request went for approval', async () => {
    m.saveOffer.mockResolvedValue({ ok: true, status: 'requested', requestId: 'r' });
    expect(await saveOfferAction(form({ ...offer, expectedVersion: '2', remove: 'yes' }))).toMatchObject({
      status: 'saved',
      message: expect.stringMatching(/^Sent for approval/) as string,
    });
    expect(m.saveOffer).toHaveBeenCalledWith(viewer, { target: { type: 'size', id: 's1' }, expectedVersion: 2, offer: null });
  });

  it('names a box that cannot be read without calling the service', async () => {
    expect(await saveOfferAction(form({ ...offer, value: 'abc' }))).toMatchObject({ status: 'error', field: 'value' });
    expect(m.saveOffer).not.toHaveBeenCalled();
  });

  it.each([
    ['offer_not_lower', 'value'],
    ['invalid_offer_value', 'value'],
    ['offer_no_price', 'value'],
    ['invalid_offer_dates', 'startsOn'],
    ['offer_dates_order', 'endsOn'],
    ['offer_ended', 'endsOn'],
  ])('puts a refusal for %s at the %s box', async (reason, field) => {
    m.saveOffer.mockResolvedValue({ ok: false, reason, message: 'No.' });
    expect(await saveOfferAction(form(offer))).toEqual({ status: 'error', field, message: 'No.' });
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });

  it('asks for a reload when the offer changed meanwhile', async () => {
    m.saveOffer.mockResolvedValue({ ok: false, reason: 'stale', message: 'Changed.' });
    expect(await saveOfferAction(form(offer))).toMatchObject({ status: 'error', reload: true });
  });
});

describe('suggesting a code', () => {
  it('gives the code, or says to choose a category', async () => {
    m.suggestProductCode.mockResolvedValue({ ok: true, code: 'R-1' });
    expect(await suggestCodeAction('c1')).toEqual({ status: 'code', code: 'R-1' });
    expect(await suggestCodeAction('')).toMatchObject({ status: 'error', message: 'Choose a shop category first.' });
  });
});

describe('a Catalog Editor and saved prices', () => {
  const editor = { ...viewer, role: 'catalog_editor' as const };
  beforeEach(() => {
    m.openAdminAction.mockResolvedValue({ allowed: true, viewer: editor });
  });

  it('sends the stored charge changes with details, even when the silver category changes', async () => {
    await saveDetailsAction(details({ ...target, method: 'calculator', silverCategoryId: 's2' }));
    expect(m.updateProduct).toHaveBeenCalledWith(editor, expect.objectContaining({ lineOverrides: product.lineOverrides }));
  });

  it.each([
    ['the details', () => m.updateProduct, () => saveDetailsAction(details(target)), 'charges_locked'],
    ['a piece weight', () => m.updatePiece, () => savePieceWeightAction(form({ pieceId: 'x', expectedVersion: '1', weight: '2' })), 'price_protected'],
    ['the sizes', () => m.saveSizes, () => saveSizesAction(form({ productId: 'p1', expectedVersion: '1' })), 'price_protected'],
  ])('shows the service refusing %s, without redrawing', async (_name, service, run, reason) => {
    service().mockResolvedValue({ ok: false, reason, message: 'Plain words.' });
    expect(await run()).toEqual({ status: 'error', message: 'Plain words.' });
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });
});

describe('saveFieldAction', () => {
  const input = { person: 'u1', productId: 'p1', field: 'name' as const, base: 'a', value: 'b', token: 't', seenVersion: 1 };

  it.each([{ status: 'signed_out' }, { status: 'refused', message: 'Your role does not allow this.' }])(
    'answers $status from the gate and saves nothing',
    async (answer) => {
      m.openAdminSave.mockResolvedValue({ allowed: false, answer });
      expect(await saveFieldAction(input)).toEqual(answer);
      expect(m.saveProductField).not.toHaveBeenCalled();
      expect(m.redirect).not.toHaveBeenCalled();
    },
  );

  it.each([
    { status: 'saved', version: 2, savedAt: 'now', stored: {}, others: [], elsewhere: [] },
    { status: 'conflict', theirs: 'c', mine: false, by: null, at: null },
  ])('passes on a $status answer without redrawing the admin, which every autosave would do', async (answer) => {
    m.openAdminSave.mockResolvedValue({ allowed: true, viewer });
    m.saveProductField.mockResolvedValue(answer);
    expect(await saveFieldAction(input)).toEqual(answer);
    expect(m.openAdminSave).toHaveBeenCalledWith('products.edit');
    expect(m.saveProductField).toHaveBeenCalledWith(viewer, input);
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });
});

describe('undoArchiveAction', () => {
  it.each([
    ['published', 'Put back. It is live again.'],
    ['draft', 'Put back as a draft.'],
  ])('says where a product put back %s is', async (state, message) => {
    m.openAdminAction.mockResolvedValue({ allowed: true, viewer });
    m.undoArchive.mockResolvedValue({ ok: true, id: 'p1', version: 3, state });
    expect(await undoArchiveAction(form(target))).toMatchObject({ status: 'saved', message });
    expect(m.undoArchive).toHaveBeenCalledWith(viewer, { id: 'p1', expectedVersion: 2 });
  });

  it('says why a product that was live came back as a draft', async () => {
    m.openAdminAction.mockResolvedValue({ allowed: true, viewer });
    m.undoArchive.mockResolvedValue({ ok: true, id: 'p1', version: 3, state: 'draft', whyNotLive: 'It needs a photo.' });
    expect(await undoArchiveAction(form(target))).toMatchObject({ status: 'saved', message: 'Put back as a draft. It needs a photo.' });
  });
});
