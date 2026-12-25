import type { AdminRole } from '@argiva/domain';
import { describe, expect, it, vi } from 'vitest';
import { MAX_PHOTOS } from '../../../../lib/photo-files';
import { MESSAGES, neededWhilePublishedMessage, notReadyMessage } from '../../../../lib/refusal-messages';
import {
  addPhoto,
  archive,
  loadProducts,
  movePiece,
  PhotoUrls,
  practiceView,
  removePhoto,
  reorderPhotos,
  replacePhoto,
  sampleProducts,
  saveProduct,
  saveProducts,
  setPhotoAlt,
  setPublished,
  setQuantity,
  type Outcome,
  type PracticeProducts,
} from './practice-products';
import { toQuery } from '../../../../modules/products/list/query';
import { readView } from '../../../../modules/products/list/read-view';
import { practiceList } from './practice-list';

/** The practice list's rows, by name, as the list screen asks for them. */
const listed = (state: PracticeProducts, params: Record<string, string> = {}) =>
  practiceList(state, toQuery(readView(params, 'name', true)), 'owner').rows;

const done = (outcome: Outcome): PracticeProducts => {
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.state;
};
const refused = (message: string) => ({ ok: false, message });
const kada = (state: PracticeProducts) => state.products.find((one) => one.name === 'Practice kada')!;
const ring = (state: PracticeProducts) => state.products.find((one) => one.name === 'Practice toe ring')!;
const photoOf = (state: PracticeProducts, outcome: Outcome) => (outcome.ok ? outcome.id! : '');

/** The kada with a photo and care instructions, so it can be published. */
function ready(): { state: PracticeProducts; id: string } {
  let state = sampleProducts();
  const { id } = kada(state);
  state = done(saveProduct(state, 'owner', { ...kada(state), id, careInstructions: 'Wipe dry.' }));
  state = done(addPhoto(state, 'owner', { productId: id, pieceId: null }));
  return { state, id };
}

function published() {
  const { state, id } = ready();
  return { state: done(setPublished(state, 'owner', { productId: id, publish: true })), id };
}

describe('practice photos', () => {
  it('adds, describes, replaces, arranges and removes, in order, starting with the product name', () => {
    let state = sampleProducts();
    const id = kada(state).id;
    const added = [1, 2, 3].map(() => {
      const outcome = addPhoto(state, 'catalog_editor', { productId: id, pieceId: null });
      const photo = photoOf(state, outcome);
      state = done(outcome);
      return photo;
    });
    expect(kada(state).photos.map((photo) => photo.id)).toEqual(added);
    expect(kada(state).photos[0]).toMatchObject({ alt: 'Practice kada', pieceId: null });

    state = done(setPhotoAlt(state, 'catalog_editor', { photoId: added[1]!, alt: '  Side view  ' }));
    expect(kada(state).photos[1]!.alt).toBe('Side view');
    expect(setPhotoAlt(state, 'owner', { photoId: added[1]!, alt: 'Side view' })).toEqual(refused(MESSAGES.nothing_changed));
    expect(setPhotoAlt(state, 'owner', { photoId: added[1]!, alt: '   ' })).toEqual(refused(MESSAGES.invalid_alt));
    expect(setPhotoAlt(state, 'owner', { photoId: added[1]!, alt: 'x'.repeat(201) })).toEqual(refused(MESSAGES.invalid_alt));

    state = done(reorderPhotos(state, 'manager', { productId: id, pieceId: null, photoIds: [added[2]!, added[0]!, added[1]!] }));
    expect(kada(state).photos.map((photo) => photo.id)).toEqual([added[2], added[0], added[1]]);
    expect(reorderPhotos(state, 'owner', { productId: id, pieceId: null, photoIds: [added[2]!, added[0]!, added[1]!] })).toEqual(
      refused(MESSAGES.nothing_changed),
    );
    expect(reorderPhotos(state, 'owner', { productId: id, pieceId: null, photoIds: [added[2]!, added[0]!] })).toEqual(refused(MESSAGES.stale));

    // The photo keeps its place and its description; only the picture on the device is new.
    const replaced = replacePhoto(state, 'owner', { photoId: added[0]! });
    state = done(replaced);
    expect(photoOf(state, replaced)).toBe(added[0]);
    expect(kada(state).photos.map((photo) => photo.id)).toEqual([added[2], added[0], added[1]]);

    const fresh = added[0]!;
    state = done(removePhoto(state, 'catalog_editor', { photoId: fresh }));
    expect(kada(state).photos).toHaveLength(2);
    expect(removePhoto(state, 'owner', { photoId: fresh })).toEqual(refused(MESSAGES.not_found));
  });

  it(`holds up to ${MAX_PHOTOS} for the product and for each piece`, () => {
    let state = sampleProducts();
    const { id, pieces } = kada(state);
    for (const pieceId of [null, pieces[0]!.id]) {
      for (let count = 0; count < MAX_PHOTOS; count += 1) state = done(addPhoto(state, 'owner', { productId: id, pieceId }));
      expect(addPhoto(state, 'owner', { productId: id, pieceId })).toEqual(refused(MESSAGES.too_many_photos));
    }
    expect(kada(state).photos).toHaveLength(MAX_PHOTOS * 2);
    // Arranging one place leaves the other alone.
    const piecePhotos = kada(state).photos.filter((photo) => photo.pieceId).map((photo) => photo.id);
    const own = kada(state).photos.filter((photo) => !photo.pieceId).map((photo) => photo.id);
    state = done(reorderPhotos(state, 'owner', { productId: id, pieceId: pieces[0]!.id, photoIds: [...piecePhotos].reverse() }));
    expect(kada(state).photos.filter((photo) => !photo.pieceId).map((photo) => photo.id)).toEqual(own);
    expect(kada(state).photos.filter((photo) => photo.pieceId).map((photo) => photo.id)).toEqual([...piecePhotos].reverse());
    // A replacement does not count as another photo.
    expect(replacePhoto(state, 'owner', { photoId: own[0]! }).ok).toBe(true);
  });

  it('puts piece photos only on a piece of a product kept by piece', () => {
    const state = sampleProducts();
    expect(addPhoto(state, 'owner', { productId: ring(state).id, pieceId: kada(state).pieces[0]!.id })).toEqual(refused(MESSAGES.not_found));
    expect(addPhoto(state, 'owner', { productId: kada(state).id, pieceId: ring(state).sizes[0]!.id })).toEqual(refused(MESSAGES.not_found));
  });

  it('follows who may change a product: editors on drafts only, nobody on an archived product', () => {
    const { state, id } = published();
    const photo = kada(state).photos[0]!.id;
    for (const role of ['catalog_editor'] as AdminRole[]) {
      expect(addPhoto(state, role, { productId: id, pieceId: null })).toEqual(refused(MESSAGES.forbidden));
      expect(setPhotoAlt(state, role, { photoId: photo, alt: 'New' })).toEqual(refused(MESSAGES.forbidden));
      expect(replacePhoto(state, role, { photoId: photo })).toEqual(refused(MESSAGES.forbidden));
      expect(removePhoto(state, role, { photoId: photo })).toEqual(refused(MESSAGES.forbidden));
    }
    expect(addPhoto(state, 'manager', { productId: id, pieceId: null }).ok).toBe(true);
    const archived = done(archive(state, 'owner', { productId: id }));
    expect(addPhoto(archived, 'owner', { productId: id, pieceId: null })).toEqual(refused(MESSAGES.archived));
    expect(removePhoto(archived, 'owner', { photoId: photo })).toEqual(refused(MESSAGES.archived));
  });

  it('keeps what publishing needs: the last product photo of a published product stays', () => {
    const { state } = published();
    const photo = kada(state).photos[0]!.id;
    expect(removePhoto(state, 'owner', { photoId: photo })).toEqual(refused(neededWhilePublishedMessage(['photo'])));
    // With another there, one may go.
    const two = done(addPhoto(state, 'owner', { productId: kada(state).id, pieceId: null }));
    expect(removePhoto(two, 'owner', { photoId: photo }).ok).toBe(true);
  });

  it('is never stored with a picture, and a stored photo has none to show', () => {
    const { state } = ready();
    const storage = new Map<string, string>();
    const device = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => void storage.set(key, value), removeItem: (key: string) => void storage.delete(key) };
    expect(saveProducts(device, state)).toBeNull();
    const stored = [...storage.values()][0]!;
    expect(stored).not.toMatch(/blob:|data:image|src/);
    const loaded = loadProducts(device);
    expect(loaded.warning).toBeNull();
    expect(kada(loaded.state).photos).toHaveLength(1);
    expect(practiceView(loaded.state, kada(loaded.state).id)!.photos.map((photo) => photo.src)).toEqual(['']);
  });
});

describe('practice publishing', () => {
  it('is for the Owner and Managers only', () => {
    const { state, id } = ready();
    expect(setPublished(state, 'catalog_editor', { productId: id, publish: true })).toEqual(refused(MESSAGES.forbidden));
    expect(setPublished(state, 'manager', { productId: id, publish: true }).ok).toBe(true);
    const live = done(setPublished(state, 'owner', { productId: id, publish: true }));
    expect(setPublished(live, 'catalog_editor', { productId: id, publish: false })).toEqual(refused(MESSAGES.forbidden));
    expect(kada(done(setPublished(live, 'manager', { productId: id, publish: false }))).state).toBe('draft');
  });

  it('names what is missing, from the same checklist', () => {
    const state = sampleProducts();
    const id = kada(state).id;
    // No photo, no care instructions. The kada has an available piece.
    expect(setPublished(state, 'owner', { productId: id, publish: true })).toEqual(
      refused(notReadyMessage(['photo', 'care'])),
    );
    expect(setPublished(state, 'owner', { productId: id, publish: false })).toEqual(refused(MESSAGES.nothing_changed));
  });

  it('is shown in the list and its filter, and changes nothing outside practice', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const { state, id } = published();
    expect(listed(state, { chip: 'live' }).map((one) => one.id)).toEqual([id]);
    expect(listed(state, { chip: 'draft' }).map((one) => one.id)).not.toContain(id);
    expect(listed(state).find((one) => one.id === id)!.state).toBe('published');
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('lets an editor restock a published product but not change its details', () => {
    const { state } = published();
    const piece = kada(state).pieces[0]!;
    expect(movePiece(state, 'catalog_editor', { pieceId: piece.id, to: 'sold' }).ok).toBe(true);
    const toeRing = ring(state);
    expect(setQuantity(state, 'catalog_editor', { sizeId: toeRing.sizes[0]!.id, quantity: 9 }).ok).toBe(true);
    expect(saveProduct(state, 'catalog_editor', { ...kada(state), id: kada(state).id, description: 'Other' })).toEqual(
      refused(MESSAGES.forbidden),
    );
  });

  it('refuses a change that takes what publishing needs from a published product, naming it', () => {
    const { state, id } = published();
    const current = kada(state);
    expect(saveProduct(state, 'owner', { ...current, id, description: '' })).toEqual(
      refused(neededWhilePublishedMessage(['description'])),
    );
    expect(saveProduct(state, 'manager', { ...current, id, careInstructions: null })).toEqual(
      refused(neededWhilePublishedMessage(['care'])),
    );
    // Other changes are allowed.
    expect(saveProduct(state, 'manager', { ...current, id, description: 'A new description.' }).ok).toBe(true);
  });

  it('is cleared by archiving, and restoring gives a draft', () => {
    const { state, id } = published();
    const archived = done(archive(state, 'manager', { productId: id }));
    expect(kada(archived).state).toBe('archived');
    expect(setPublished(archived, 'owner', { productId: id, publish: true })).toEqual(refused(MESSAGES.archived));
    expect(listed(archived, { chip: 'live' })).toEqual([]);
    const back = done(archive(archived, 'owner', { productId: id, restore: true }));
    expect(kada(back).state).toBe('draft');
    expect(kada(back).photos).toHaveLength(1);
  });

  it('can be unpublished, and then its photos may be removed', () => {
    const { state, id } = published();
    const draft = done(setPublished(state, 'owner', { productId: id, publish: false }));
    expect(removePhoto(draft, 'catalog_editor', { photoId: kada(draft).photos[0]!.id }).ok).toBe(true);
  });
});

describe('what is stored must be complete', () => {
  const keep = (state: PracticeProducts) => {
    const items = new Map<string, string>();
    const device = {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key),
    };
    saveProducts(device, state);
    return loadProducts(device);
  };
  const withKada = (change: (product: ReturnType<typeof kada>) => void) => {
    const state = structuredClone(published().state);
    change(kada(state));
    return state;
  };
  const unreadable = (state: PracticeProducts) => {
    const loaded = keep(state);
    expect(loaded.warning).toMatch(/could not be read/);
    expect(kada(loaded.state).state).toBe('draft');
  };

  it('keeps a published product as it was', () => {
    const loaded = keep(published().state);
    expect(loaded.warning).toBeNull();
    expect(kada(loaded.state).state).toBe('published');
  });

  it.each([
    ['more photos than allowed', (p: ReturnType<typeof kada>) => void (p.photos = Array.from({ length: MAX_PHOTOS + 1 }, (_, n) => ({ id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`, pieceId: null, alt: 'x' })))],
    ['a photo of a piece it does not have', (p: ReturnType<typeof kada>) => void p.photos.push({ id: '00000000-0000-4000-8000-000000000199', pieceId: '00000000-0000-4000-8000-000000000198', alt: 'x' })],
    ['a repeated photo', (p: ReturnType<typeof kada>) => void p.photos.push({ ...p.photos[0]! })],
    ['a photo with no description', (p: ReturnType<typeof kada>) => void (p.photos[0]!.alt = '')],
    ['a photo holding a picture', (p: ReturnType<typeof kada>) => void Object.assign(p.photos[0]!, { src: 'blob:x' })],
  ])('drops %s, with the usual message', (_name, change) => {
    unreadable(withKada(change));
  });

  it.each([
    ['a photo', (p: ReturnType<typeof kada>) => void (p.photos = [])],
    ['care instructions', (p: ReturnType<typeof kada>) => void (p.careInstructions = null)],
  ])('loads a published product without %s as a draft, keeping the rest of practice', (_name, change) => {
    const state = withKada(change);
    state.lowStockLimit = 7;
    const loaded = keep(state);
    expect(loaded.warning).toBeNull();
    expect(kada(loaded.state).state).toBe('draft');
    expect(loaded.state.lowStockLimit).toBe(7);
  });

  it('allows a published product that has lost its price and stock', () => {
    const state = withKada((p) => void (p.pieces = p.pieces.map((piece) => ({ ...piece, state: 'sold' as const }))));
    expect(keep(state).warning).toBeNull();
  });
});

describe('where practice photos are shown from', () => {
  it('makes an address for each file, and gives it up when the photo goes, on reset and on leaving', () => {
    const made: string[] = [];
    const freed: string[] = [];
    const urls = new PhotoUrls((file) => {
      made.push((file as File).name);
      return `blob:${(file as File).name}`;
    }, (url) => void freed.push(url));
    const one = new File(['a'], 'one.png', { type: 'image/png' });
    const two = new File(['b'], 'two.png', { type: 'image/png' });
    urls.hold('a', one);
    urls.hold('b', two);
    expect(urls.get('a')).toBe('blob:one.png');
    expect(urls.get('missing')).toBe('');
    urls.keepOnly(new Set(['b']));
    expect(freed).toEqual(['blob:one.png']);
    expect(urls.get('a')).toBe('');
    urls.hold('b', one);
    expect(freed).toEqual(['blob:one.png', 'blob:two.png']);
    urls.clear();
    expect(freed).toEqual(['blob:one.png', 'blob:two.png', 'blob:one.png']);
    expect(urls.get('b')).toBe('');
  });

  it('shows a held picture in the product view', () => {
    const { state, id } = ready();
    const urls = new PhotoUrls(() => 'blob:here', () => undefined);
    urls.hold(kada(state).photos[0]!.id, new Blob(['x']));
    expect(practiceView(state, id, urls)!.photos[0]).toMatchObject({ src: 'blob:here', alt: 'Practice kada', pieceId: null });
  });
});
