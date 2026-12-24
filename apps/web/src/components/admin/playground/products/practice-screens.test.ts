import { describe, expect, it } from 'vitest';
import { savedVersion } from '../../../../modules/products/page/prices-seen';
import { PhotoUrls } from './photo-urls';
import { practiceFind, practiceList } from './practice-list';
import { addressOfHash, hrefOf, routeOf } from './practice-nav';
import { practicePage } from './practice-page';
import { copyProduct, sampleProducts, savePrice, type PracticeProducts } from './practice-products';
import { practiceFacts, practiceShop } from './practice-shop';

const query = { chip: 'all' as const, sort: 'name' as const, categoryIds: [], silver: [], noPhoto: false };
const done = (outcome: ReturnType<typeof savePrice>): PracticeProducts => {
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.state;
};

describe('price versions rise as on the server', () => {
  it('starts a new size at 1 and adds 1 per saved price', () => {
    const state = sampleProducts();
    const ring = state.products.find((one) => one.name === 'Practice toe ring')!;
    const copied = copyProduct(state, 'owner', { productId: ring.id });
    if (!copied.ok) throw new Error(copied.message);
    const fresh = copied.state.products.find((one) => one.id === copied.id)!.sizes[0]!;
    expect(fresh.priceVersion).toBe(1);
    const priced = done(savePrice(copied.state, 'owner', { target: { type: 'size', id: fresh.id }, typedPricePaise: 60000 }));
    const after = priced.products.find((one) => one.id === copied.id)!.sizes[0]!;
    expect(after.priceVersion).toBe(savedVersion({ priceVersion: 1, priced: false }));
    // The +2 of a new weight clearing an old price in the same save is in practice-desk.test.ts.
  });
});

describe('the list in practice', () => {
  const state = sampleProducts();

  it('searches names and codes, counts each chip and hides Waiting from those who set no prices', () => {
    const all = practiceList(state, query, 'owner');
    expect(all.rows.map((row) => row.name)).toEqual([...all.rows.map((row) => row.name)].sort((a, b) => a.localeCompare(b)));
    expect(all.counts.all).toBe(all.rows.length);
    expect(practiceList(state, { ...query, q: 'PK-1-2' }, 'owner').rows.map((row) => row.name)).toEqual(['Practice kada']);
    expect(practiceList(state, query, 'catalog_editor').counts).not.toHaveProperty('waiting');
  });

  it('finds a whole piece code', () => {
    expect(practiceFind(state, ' pk-1-2 ')).toMatchObject({ pieceId: expect.any(String) as string, archived: false });
    expect(practiceFind(state, 'PK-1-')).toBeNull();
  });
});

describe('the page in practice', () => {
  it('shows a photo the page does not hold as not kept, and no price to a Catalog Editor', () => {
    const state = sampleProducts();
    const kada = state.products.find((one) => one.name === 'Practice kada')!;
    kada.photos.push({ id: 'p1', pieceId: null, alt: 'Front' });
    const page = practicePage(state, kada.id, 'catalog_editor', new PhotoUrls())!;
    expect(page.product.photos[0]!.src).toBe('');
    expect(page.product.prices).toBeNull();
  });
});

describe('practice addresses', () => {
  it('keeps the real words after "#" on its own page, and reads them back', () => {
    const href = hrefOf('/admin/products/a1?piece=p2');
    expect(href).toBe('/admin/playground?tab=products#/products/a1?piece=p2');
    expect(routeOf(addressOfHash(href.slice(href.indexOf('#')))!)).toEqual({ at: 'product', id: 'a1', piece: 'p2' });
    expect(routeOf('/admin/products?chip=live')).toEqual({ at: 'list', params: { chip: ['live'] } });
    expect(routeOf('/admin/products/new').at).toBe('add');
    expect(routeOf('/admin/categories').at).toBe('values');
    expect(routeOf('/admin').at).toBe('approvals');
    // A jump within the page is not one of practice's.
    expect(addressOfHash('#price')).toBeNull();
  });
});

describe('the preview of a practice product', () => {
  it('shows what a shopper would, with waiting prices only when asked and allowed', () => {
    const state = sampleProducts();
    const kada = state.products.find((one) => one.name === 'Practice kada')!;
    const asked = done(savePrice(state, 'manager', { target: { type: 'piece', id: kada.pieces[1]!.id }, typedPricePaise: 60000 }));
    const options = (waiting: boolean, role: 'manager' | 'catalog_editor') => practiceShop(asked, kada.id, { waiting, role })!.options.length;
    expect(options(true, 'manager')).toBe(options(false, 'manager') + 1);
    expect(options(true, 'catalog_editor')).toBe(options(false, 'catalog_editor'));
    expect(practiceFacts(asked, kada.id, 'manager')).toMatchObject({ customersSee: false, hasWaiting: true });
    expect(practiceFacts(asked, 'nothing', 'manager')).toBeNull();
  });
});
