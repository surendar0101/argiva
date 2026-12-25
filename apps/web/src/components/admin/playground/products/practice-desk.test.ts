import type { AdminRole } from '@argiva/domain';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { priceMark } from '../../../../lib/price-mark';
import { MESSAGES, neededWhilePublishedMessage, PRICES_CHANGED, SIZE_PRICE_WAITING, sizeInUseMessage } from '../../../../lib/refusal-messages';
import { fieldValues } from '../../../../lib/product-field-values';
import type { ProductDesk } from '../../../../modules/products/desk';
import type { QuickAddDesk } from '../../../../modules/products/quick-add/desk';
import { useSave } from '../../../../modules/products/quick-add/save';
import { createSaveEngine } from '../../../../modules/products/saves/engine';
import { uploadPhoto } from '../../products/photos-flow';
import { clearPractice } from '../clear-practice';
import { PRACTICE_ENDED, practiceDesk, practiceQuickAddDesk, type PracticeDeskOptions } from './practice-desk';
import { PhotoUrls } from './photo-urls';
import { savePrice } from './price-actions';
import { sampleProducts } from './samples';
import { addPieces } from './stock-actions';
import { PRODUCTS_KEY } from './store';
import { readStored } from './stored';
import type { PracticeProducts } from './types';
import { usePractice } from './use-practice';
import { practiceView } from './views';

/** No server action may be reached from practice. */
const server = vi.hoisted(() => vi.fn(() => Promise.reject(new Error('the server was called'))));
const actions = vi.hoisted(() => (names: string[]) => Object.fromEntries(names.map((name) => [name, server])));
vi.mock('../../../../app/admin/(signed-in)/products/actions', () =>
  actions(['addPiecesAction', 'archiveProductAction', 'copyProductAction', 'movePieceAction', 'restoreProductAction', 'saveOfferAction', 'savePieceWeightAction', 'savePriceAction', 'undoArchiveAction']),
);
vi.mock('../../../../app/admin/(signed-in)/products/photo-actions', () =>
  actions(['cancelPhotoUploadAction', 'finishPhotoUploadAction', 'removePhotoAction', 'reorderPhotosAction', 'requestPhotoUploadAction', 'savePhotoAltAction']),
);
vi.mock('../../../../app/admin/(signed-in)/products/publish-actions', () => actions(['publishProductAction', 'unpublishProductAction']));
vi.mock('../../../../app/admin/(signed-in)/products/stock-actions', () => actions(['saveStockTableAction']));
vi.mock('../../../../app/admin/(signed-in)/products/setup-actions', () => actions(['saveSetupAction']));
vi.mock('../../../../app/admin/(signed-in)/products/quick-add-actions', () =>
  actions(['codeTakenAction', 'careFromLastAction', 'nextCodeAction', 'quickAddAction']),
);

const network = vi.fn(() => Promise.reject(new Error('the network was used')));
beforeEach(() => vi.stubGlobal('fetch', network));
afterEach(() => {
  expect(server).not.toHaveBeenCalled();
  expect(network).not.toHaveBeenCalled();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

function setup(role: AdminRole = 'owner', extra: Partial<PracticeDeskOptions> = {}) {
  const hook = renderHook(() => usePractice('asha'));
  const options = (as: AdminRole): PracticeDeskOptions => ({
    userId: 'asha',
    role: as,
    apply: (action) => {
      let outcome!: ReturnType<typeof action>;
      act(() => void (outcome = hook.result.current.apply(action)));
      return outcome;
    },
    read: hook.result.current.read,
    urls: new PhotoUrls(
      () => 'blob:practice',
      () => {},
    ),
    ...extra,
  });
  const first = options(role);
  return {
    desk: practiceDesk(first),
    quick: practiceQuickAddDesk(first),
    as: (other: AdminRole) => practiceDesk({ ...first, role: other }),
    urls: first.urls,
    apply: first.apply,
    state: (): PracticeProducts => first.read()!,
  };
}

const named = (state: PracticeProducts, name: string) => state.products.find((one) => one.name === name)!;
const ring = (state: PracticeProducts) => named(state, 'Practice toe ring');
const kada = (state: PracticeProducts) => named(state, 'Practice kada');
const version = (product: { version?: number | undefined }) => product.version ?? 1;
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const file = () => new File(['picture'], 'a.jpg', { type: 'image/jpeg' });
const token = () => crypto.randomUUID();
const send = (desk: ProductDesk, save: Partial<Parameters<ProductDesk['saveField']>[0]> & { productId: string }) =>
  desk.saveField(
    { person: 'asha', field: 'name', base: null, value: null, token: token(), seenVersion: 1, ...save },
    { signal: new AbortController().signal, keepalive: false },
  );
const fieldsFor = (state: PracticeProducts) => ({ id: ring(state).id, expectedVersion: String(version(ring(state))) });

/** A published ring: photo and care, then Publish. */
async function publishedRing(made: ReturnType<typeof setup>) {
  const { desk, state } = made;
  const productId = ring(state()).id;
  await send(desk, { productId, field: 'careInstructions', base: null, value: 'Wipe dry.' });
  await uploadPhoto(file(), { productId, pieceId: null, replacesPhotoId: null }, desk.photos, () => {});
  const seen = practiceView(state(), productId)!;
  const prices = priceMark(seen.sizes.map((one) => ({ ...one, priced: one.price !== null })));
  return { productId, prices, answer: await desk.publish(form({ ...fieldsFor(state()), seenPrices: prices })) };
}

describe('what the desk is', () => {
  it('is practice, for the role being tried, with its own preview address', () => {
    const { desk, quick } = setup('manager');
    const both: [ProductDesk, QuickAddDesk] = [desk, quick];
    for (const one of both) expect(one).toMatchObject({ space: 'practice', role: 'manager', person: 'asha' });
    expect(desk.previewHref('a b')).toBe('/admin/playground/preview/products/a%20b?role=manager');
    expect(desk.saves()).toBe(desk.saves());
    expect(desk.saves().send).toBe(desk.saveField);
  });
});

describe('field saves', () => {
  it('saves a field, tidied, and moves only that product on', async () => {
    const { desk, state } = setup();
    const before = state();
    const productId = ring(before).id;
    const answer = await send(desk, { productId, base: 'Practice toe ring', value: '  Toe ring two ' });
    expect(answer).toMatchObject({ status: 'saved', version: 2, wrote: true, stored: { name: 'Toe ring two' }, others: [], elsewhere: [] });
    expect(version(state().products[0]!)).toBe(2);
    expect(version(kada(state()))).toBe(1);
  });

  it('answers a clash with what is kept, and refuses as the server does', async () => {
    const { desk, as, state } = setup();
    const productId = ring(state()).id;
    await send(desk, { productId, base: 'Practice toe ring', value: 'Theirs' });
    expect(await send(desk, { productId, base: 'Practice toe ring', value: 'Mine' })).toEqual({
      status: 'conflict',
      theirs: 'Theirs',
      mine: true,
      by: null,
      at: null,
    });
    expect(await send(desk, { productId, field: 'code', base: 'PTR-1', value: 'PK-1' })).toEqual({ status: 'refused', message: MESSAGES.duplicate_code });
    expect(await send(desk, { productId, person: 'ravi' })).toEqual({ status: 'other_person' });
    expect(await send(desk, { productId, seenVersion: 99 })).toEqual({ status: 'refused', message: MESSAGES.invalid_details });
    expect(await send(as('manager'), { productId: 'none', base: 'a', value: 'b' })).toEqual({ status: 'refused', message: MESSAGES.not_found });
  });

  it('takes the same token once, and no other value with it', async () => {
    const { desk, state } = setup();
    const save = { productId: ring(state()).id, base: 'Practice toe ring', value: 'Once', token: token() };
    const first = await send(desk, save);
    const revision = state().revision;
    expect(await send(desk, save)).toEqual(first);
    expect(state().revision).toBe(revision);
    expect(await send(desk, { ...save, value: 'Twice' })).toEqual({ status: 'refused', message: MESSAGES.invalid_details });
  });

  it('holds a published product to what it needs, and says when it moved', async () => {
    const made = setup();
    const { productId } = await publishedRing(made);
    const { desk, state } = made;
    const now = version(ring(state()));
    expect(await send(desk, { productId, field: 'careInstructions', base: 'Wipe dry.', value: '', seenVersion: now })).toEqual({
      status: 'refused',
      message: 'A live product needs care instructions.',
    });
    expect(neededWhilePublishedMessage(['care'])).not.toBe('A live product needs care instructions.');
    expect(await send(desk, { productId, field: 'name', base: 'Practice toe ring', value: 'Late', seenVersion: 1 })).toEqual({
      status: 'moved',
      state: 'published',
      by: null,
      at: null,
    });
  });
});

describe('setup', () => {
  it('changes how the price is set, and refuses an old version', async () => {
    const { desk, state } = setup();
    const made = await desk.saveSetup({ id: kada(state()).id, expectedVersion: 9, tracking: 'count' });
    expect(made).toEqual({ status: 'error', message: MESSAGES.stale });
    // The sample kada has pieces, so its structure is locked.
    expect(await desk.saveSetup({ id: kada(state()).id, expectedVersion: 1, tracking: 'count' })).toEqual({
      status: 'error',
      message: MESSAGES.structure_locked,
    });
  });
});

/** The rows of the ring's two sizes, as the table sends them. */
function rows(state: PracticeProducts, change: Record<number, Partial<{ quantity: number; paise: number; version: number; ticked: boolean }>> = {}) {
  return ring(state).sizes.map((size, index) => {
    const wanted = change[index] ?? {};
    return {
      sizeValueId: size.sizeValueId,
      ticked: wanted.ticked ?? true,
      quantity: wanted.quantity ?? size.quantity,
      weightCentigrams: null,
      expectedVersion: wanted.version ?? version(size),
      ...(wanted.ticked === false ? { seenPriceVersion: size.priceVersion } : {}),
      ...(wanted.paise === undefined ? {} : { price: { paise: wanted.paise, expectedVersion: size.priceVersion } }),
    };
  });
}
const table = (desk: ProductDesk, state: PracticeProducts, sent = rows(state), key = token()) =>
  desk.saveTable({ productId: ring(state).id, expectedVersion: version(ring(state)), token: key, rows: sent });

describe('the one Save of the size table', () => {
  it('saves row by row, once for a token', async () => {
    const { desk, state } = setup();
    const before = state();
    const sent = rows(before, { 0: { quantity: 9, paise: 60000 }, 1: { quantity: 3, version: 7 } });
    const key = token();
    const answer = await table(desk, before, sent, key);
    expect(answer).toEqual({
      ok: true,
      version: 1,
      rows: [
        { sizeValueId: sent[0]!.sizeValueId, ok: true },
        { sizeValueId: sent[1]!.sizeValueId, ok: false, message: MESSAGES.stale },
      ],
    });
    expect(ring(state()).sizes.map((one) => [one.quantity, one.price!.beforeGstPaise])).toEqual([
      [9, 60000],
      [1, 50000],
    ]);
    const revision = state().revision;
    expect(await desk.saveTable({ productId: ring(before).id, expectedVersion: 1, token: key, rows: sent })).toEqual(answer);
    expect(state().revision).toBe(revision);
  });

  it('starts a newly ticked size at price version 1, as the server does', async () => {
    const { desk, state } = setup();
    const sizeValueId = state().sizeLists[0]!.values[2]!.id;
    await table(desk, state(), [...rows(state()), { sizeValueId, ticked: true, quantity: 0, weightCentigrams: null, expectedVersion: null as unknown as number }]);
    expect(ring(state()).sizes.find((size) => size.sizeValueId === sizeValueId)!.priceVersion).toBe(1);
  });

  it('keeps the stock and names the price it refused', async () => {
    const { as, state } = setup();
    const answer = await table(as('catalog_editor'), state(), rows(state(), { 0: { quantity: 8, paise: 60000 } }));
    expect(answer).toMatchObject({ ok: true, rows: [{ ok: false, message: `Stock saved. ${MESSAGES.forbidden}` }, { ok: true }] });
    expect(ring(state()).sizes[0]!.quantity).toBe(8);
  });

  it('moves the product on when a size goes, and refuses a stale product', async () => {
    const { desk, state } = setup();
    expect(await table(desk, state(), rows(state(), { 1: { ticked: false } }))).toMatchObject({
      version: 1,
      rows: [{ ok: true }, { ok: false, message: sizeInUseMessage('14') }],
    });
    await table(desk, state(), rows(state(), { 1: { quantity: 0 } }));
    const unticked = await table(desk, state(), rows(state(), { 1: { ticked: false } }));
    expect(unticked).toMatchObject({ ok: true, version: 2, rows: [{ ok: true }, { ok: true }] });
    expect(ring(state()).sizes).toHaveLength(1);
    const stale = await desk.saveTable({ productId: ring(state()).id, expectedVersion: 99, token: token(), rows: rows(state()) });
    expect(stale).toEqual({ ok: false, reason: 'stale', message: MESSAGES.stale });
  });

  it('A: a size price passes over a piece with its own request waiting', () => {
    const { state, apply } = setup();
    // A piece-rate kada by piece: its size price goes to the pieces that wait.
    const id = kada(state()).id;
    apply((now) => {
      const next = structuredClone(now);
      const product = kada(next);
      Object.assign(product, { method: 'piece_rate', purity: '92.5', purityVerified: false, finish: 'plain' });
      delete (product as Partial<typeof product>).silverCategoryId;
      product.pieces = [];
      return { ok: true, state: next };
    });
    apply((now) => addPieces(now, 'owner', { productId: id, sizeId: kada(now).sizes[0]!.id, count: 2 }));
    const [first] = kada(state()).pieces;
    apply((now) => savePrice(now, 'manager', { target: { type: 'piece', id: first!.id }, typedPricePaise: 70000 }));
    apply((now) => savePrice(now, 'owner', { target: { type: 'size', id: kada(now).sizes[0]!.id }, typedPricePaise: 90000 }));
    expect(kada(state()).pieces.map((one) => one.price?.beforeGstPaise ?? null)).toEqual([null, 90000]);
  });

  it('B: a new weight waits while a price request does, for who may not clear prices', async () => {
    const { desk, as, state, apply } = setup();
    const id = ring(state()).id;
    apply((now) => {
      const next = structuredClone(now);
      const product = ring(next);
      Object.assign(product, { method: 'calculator', silverCategoryId: next.silver[0]!.id, purity: null, finish: null, purityVerified: null });
      for (const size of product.sizes) Object.assign(size, { price: null, priceVersion: 0, weightCentigrams: 500 });
      return { ok: true, state: next };
    });
    apply((now) => savePrice(now, 'manager', { target: { type: 'size', id: ring(now).sizes[0]!.id } }));
    const reweighed = (weight: number) =>
      rows(state()).map((row, index) => ({ ...row, weightCentigrams: index ? 500 : weight, seenPriceVersion: ring(state()).sizes[index]!.priceVersion }));
    const sent = reweighed(600);
    const answer = await desk.saveTable({ productId: id, expectedVersion: version(ring(state())), token: token(), rows: sent });
    expect(answer).toEqual({ ok: true, version: 2, rows: sent.map(({ sizeValueId }) => ({ sizeValueId, ok: true })) });
    // The Owner may clear, so it went through; a Manager may not.
    apply((now) => savePrice(now, 'manager', { target: { type: 'size', id: ring(now).sizes[0]!.id } }));
    const again = reweighed(700);
    const refused = await as('manager').saveTable({ productId: id, expectedVersion: version(ring(state())), token: token(), rows: again });
    expect(refused).toMatchObject({ ok: true, rows: [{ ok: false, message: SIZE_PRICE_WAITING }, { ok: true }] });
  });
});

describe('publishing and putting away', () => {
  it('C: refuses a price the publisher never saw, and answers the target', async () => {
    const made = setup();
    const { desk, state } = made;
    const { productId, prices, answer } = await publishedRing(made);
    expect(answer).toEqual({
      status: 'saved',
      message: 'Published. In practice nothing changes in the shop: practice products are never shown to shoppers.',
      target: { id: productId, version: version(ring(state())) },
    });
    expect(await desk.publish(form({ ...fieldsFor(state()), seenPrices: prices }))).toMatchObject({ message: MESSAGES.nothing_changed });
    expect(await desk.unpublish(form(fieldsFor(state())))).toMatchObject({ status: 'saved', target: { id: productId } });
    // Not sent, it matches no priced product.
    expect(await desk.publish(form(fieldsFor(state())))).toEqual({ status: 'error', message: PRICES_CHANGED, reload: true });
    expect(await desk.publish(form({ id: productId, expectedVersion: '1', seenPrices: prices }))).toMatchObject({ message: MESSAGES.stale });
  });

  it('archives with what was set aside, and undoes within the minute', async () => {
    const made = setup();
    const { desk, as, state, apply } = made;
    const { productId } = await publishedRing(made);
    apply((now) => savePrice(now, 'manager', { target: { type: 'size', id: ring(now).sizes[0]!.id }, typedPricePaise: 60000 }));
    expect(await as('catalog_editor').archive(form(fieldsFor(state())))).toEqual({ status: 'error', message: MESSAGES.forbidden });
    const archived = await desk.archive(form(fieldsFor(state())));
    expect(archived).toEqual({
      status: 'saved',
      message: 'Archived. It can be restored at any time.',
      target: { id: productId, version: version(ring(state())) },
      setAside: { prices: 1, offers: 0 },
    });
    expect(await desk.undoArchive(form(fieldsFor(state())))).toMatchObject({ status: 'saved', message: 'Put back. It is live again.' });
    expect(ring(state()).state).toBe('published');
    await desk.archive(form(fieldsFor(state())));
    vi.useFakeTimers({ now: Date.now() + 61_000 });
    expect(await desk.undoArchive(form(fieldsFor(state())))).toEqual({ status: 'error', message: MESSAGES.undo_expired });
    vi.useRealTimers();
    expect(await desk.restore(form(fieldsFor(state())))).toMatchObject({ status: 'saved', message: 'Brought back as a draft.' });
  });

  it('copies once for a token and opens the copy', async () => {
    const openProduct = vi.fn();
    const { desk, state } = setup('owner', { openProduct });
    const sent = form({ ...fieldsFor(state()), token: token() });
    const first = await desk.copy(sent);
    expect(await desk.copy(sent)).toEqual(first);
    expect(state().products).toHaveLength(3);
    expect(openProduct).toHaveBeenLastCalledWith(state().products[2]!.id);
  });
});

describe('forms and photos', () => {
  it('start saved messages with Practice and check the version sent', async () => {
    const { desk, state } = setup();
    const size = ring(state()).sizes[0]!;
    const price = { targetType: 'size', targetId: size.id, price: '600', expectedVersion: String(size.priceVersion) };
    expect(await desk.savePrice(form(price))).toMatchObject({ status: 'saved', message: expect.stringMatching(/^Practice: (?!Practice)/) as string });
    expect(await desk.savePrice(form(price))).toEqual({ status: 'error', message: MESSAGES.stale, reload: true });
    const added = form({ productId: kada(state()).id, sizeId: kada(state()).sizes[0]!.id, weights: '12', expectedVersion: '1' });
    expect(await desk.addPieces(added)).toMatchObject({ status: 'saved', message: 'Practice: Added 1 piece: PK-1-3.' });
    expect(await desk.addPieces(added)).toMatchObject({ message: MESSAGES.stale });
  });

  it('holds photos in the browser and changes them by version', async () => {
    const { desk, state, urls } = setup();
    const productId = ring(state()).id;
    const target = { productId, pieceId: null, replacesPhotoId: null };
    expect(await uploadPhoto(file(), target, desk.photos, () => {})).toBeNull();
    const photo = ring(state()).photos[0]!;
    expect(urls.get(photo.id)).toBe('blob:practice');
    expect(version(ring(state()))).toBe(2);
    expect(await uploadPhoto(file(), { ...target, replacesPhotoId: photo.id }, desk.photos, () => {})).toBeNull();
    expect(version(ring(state()))).toBe(3);
    expect(await desk.photos.remove(form({ photoId: photo.id, expectedVersion: '2' }))).toMatchObject({ message: MESSAGES.stale });
    expect(await desk.photos.remove(form({ photoId: photo.id, expectedVersion: '3' }))).toMatchObject({ status: 'saved' });
  });
});

describe('Quick add', () => {
  const sheet = (state: PracticeProducts, key = token()) => ({
    token: key,
    details: {
      name: 'New ring',
      code: '',
      categoryId: state.categories[0]!.id,
      tracking: 'count' as const,
      method: 'piece_rate' as const,
      purity: '92.5' as const,
      finish: 'plain' as const,
      careInstructions: 'Keep dry.',
    },
    sizes: [{ sizeValueId: null, quantity: 4 }],
    prices: [{ sizeValueId: null, paise: 40000 }],
  });

  it('makes the draft with stock and price, once, and gives the prices for Publish', async () => {
    const { quick, state } = setup();
    const sent = sheet(state());
    const answer = await quick.quickAdd.create(sent);
    const made = named(state(), 'New ring');
    expect(answer).toEqual({
      ok: true,
      id: made.id,
      version: version(made),
      code: made.code,
      prices: priceMark(made.sizes.map((one) => ({ ...one, priced: one.price !== null }))),
    });
    expect(made.sizes[0]).toMatchObject({ quantity: 4, price: { beforeGstPaise: 40000 } });
    expect(await quick.quickAdd.create(sent)).toEqual(answer);
    expect(state().products).toHaveLength(3);
    expect(await quick.quickAdd.create({ ...sent, sizes: [] })).toMatchObject({ ok: false, reason: 'invalid_sizes' });
    expect(await quick.quickAdd.codeTaken(made.code.toLowerCase())).toBe(true);
    expect(await quick.quickAdd.careFrom(made.categoryId)).toEqual({ care: 'Keep dry.', from: 'New ring' });
    expect(await quick.quickAdd.nextCode(made.categoryId)).not.toBe(made.code);
    expect(await quick.quickAdd.create({ ...sheet(state()), details: { ...sent.details, code: made.code } })).toMatchObject({
      ok: false,
      reason: 'duplicate_code',
    });
  });

  it('refuses a price from a Catalog Editor and keeps nothing', async () => {
    const { state, quick } = setup('catalog_editor');
    expect(await quick.quickAdd.create(sheet(state()))).toEqual({ ok: false, reason: 'forbidden', message: MESSAGES.forbidden });
    expect(state().products).toHaveLength(2);
  });
});

describe('the screens’ own saving, on this desk', () => {
  it('saves a field through the saving engine', async () => {
    const { desk, state } = setup();
    const product = ring(state());
    const engine = createSaveEngine({
      ...desk.saves(),
      productId: product.id,
      space: desk.space,
      version: 1,
      values: fieldValues(product),
    });
    const stop = engine.start();
    await vi.waitFor(() => expect(engine.page().ready).toBe(true));
    engine.set('name', 'Through the engine', { now: true });
    await act(() => engine.idle());
    expect(ring(state())).toBeUndefined();
    expect(named(state(), 'Through the engine').version).toBe(2);
    expect(engine.page()).toMatchObject({ unsaved: 0, actionVersion: 2, outOfDate: false });
    stop();
  });

  it('runs a Quick add sheet with a photo through to live', async () => {
    const { quick, state } = setup();
    const done = vi.fn();
    const hook = renderHook(() => useSave(quick, done, () => Promise.resolve(null)));
    const sent = {
      details: {
        name: 'Sheet ring',
        code: '',
        categoryId: state().categories[0]!.id,
        tracking: 'count' as const,
        method: 'piece_rate' as const,
        purity: '92.5' as const,
        finish: 'plain' as const,
        description: 'Made up.',
        careInstructions: 'Keep dry.',
      },
      sizes: [{ sizeValueId: null, quantity: 2 }],
      prices: [{ sizeValueId: null, paise: 40000 }],
    };
    await act(() => hook.result.current.run('publish', sent, [{ file: file() } as never]));
    expect(hook.result.current.said).toBeNull();
    expect(named(state(), 'Sheet ring')).toMatchObject({ state: 'published', version: 4 });
    expect(done).toHaveBeenCalledWith('publish', expect.objectContaining({ version: 3 }));
  });
});

describe('when practice has ended', () => {
  it('says so in each caller’s form, writes nothing and never throws', async () => {
    const { desk, quick, state } = setup();
    const productId = ring(state()).id;
    act(() => clearPractice(window.localStorage));
    const ended = { status: 'error', message: PRACTICE_ENDED };
    expect(await send(desk, { productId })).toEqual({ status: 'refused', message: PRACTICE_ENDED });
    expect(await desk.saveSetup({ id: productId, expectedVersion: 1 })).toEqual({ ...ended, reason: 'signed_out' });
    const refusal = { ok: false, reason: 'signed_out', message: PRACTICE_ENDED };
    expect(await desk.saveTable({ productId, expectedVersion: 1, token: token(), rows: [] })).toEqual(refusal);
    expect(await desk.mayStillSave(productId)).toEqual(refusal);
    const forms = [desk.saveWeight, desk.addPieces, desk.movePiece, desk.savePrice, desk.saveOffer, desk.publish, desk.unpublish, desk.archive, desk.restore, desk.undoArchive, desk.copy, desk.photos.reorder, desk.photos.remove, desk.photos.saveAlt];
    for (const action of forms) expect(await action(form({}))).toEqual(ended);
    expect(await desk.photos.request({ productId, pieceId: null, replacesPhotoId: null, contentType: 'image/jpeg', bytes: 1 })).toEqual(ended);
    expect(await desk.photos.finish('x')).toEqual(ended);
    await desk.photos.cancel('x');
    expect(await quick.quickAdd.create({} as never)).toEqual(refusal);
    expect([await quick.quickAdd.careFrom('x'), await quick.quickAdd.codeTaken('x'), await quick.quickAdd.nextCode('x')]).toEqual([null, false, null]);
    expect(window.localStorage.getItem(PRODUCTS_KEY)).toBeNull();
  });
});

describe('practice saved before this desk', () => {
  it('opens, with every record at version 1', () => {
    // The samples carry no version, as practice saved by the previous release does not.
    const old = JSON.parse(JSON.stringify(sampleProducts())) as PracticeProducts;
    expect(JSON.stringify(old)).not.toContain('"version":');
    window.localStorage.setItem(PRODUCTS_KEY, JSON.stringify(old));
    const { state } = setup();
    expect(state().products).toHaveLength(2);
    expect(practiceView(state(), ring(state()).id)).toMatchObject({ version: 1, sizes: [{ version: 1 }, { version: 1 }] });
    expect(readStored(old)).not.toBeNull();
  });
});
