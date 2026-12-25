/** Small points of the product page, each found by review. */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { product as view } from '../../../components/admin/products/fixtures';
import type { ProductSizeView, ProductView } from '../../../server/admin/product-reads';
import { setup, type Given } from './test-page';
import { typedTitle } from './typed-sheet';
import { ARCHIVED_LOCK } from './words';

vi.mock('next/navigation', () => ({ useRouter: () => router }));
const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 200 }))));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  window.location.hash = '';
});

const size = (value: string, over: Partial<ProductSizeView> = {}): ProductSizeView => ({
  id: `z${value}`,
  sizeValueId: `v${value}`,
  label: value,
  quantity: 0,
  weightCentigrams: null,
  price: null,
  version: 1,
  priceVersion: 1,
  ...over,
});
const counted: Partial<ProductView> = { tracking: 'count', method: 'piece_rate', silverCategoryId: null, pieces: [], sizes: [size('12', { quantity: 2 })] };
const page = (given: Given = {}) => setup({ ...given, over: { ...counted, ...given.over } });
const box = (name: string) => screen.getByLabelText<HTMLInputElement>(name, { selector: 'input' });
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } });
const bar = () => within(screen.getByRole('region', { name: 'Publishing' }));
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const tick = () => act(() => new Promise<void>((done) => setTimeout(done, 0)));

describe('the product page', () => {
  it('has one Preview, in the bar, which is there at every width', () => {
    page();
    expect(screen.getAllByRole('button', { name: 'Preview' })).toHaveLength(1);
    expect(bar().getByRole('button', { name: 'Preview' })).toBeInTheDocument();
  });

  it('puts the comma of the Missing list against its word, inside the same box', () => {
    page({ over: { careInstructions: '', description: '', photos: [] } });
    const care = bar().getByRole('link', { name: 'care' });
    expect(care.textContent).toBe('care,');
    expect(care.querySelector('[aria-hidden]')).toHaveTextContent(',');
  });

  it('says on locked Basics the words of the button that undoes it', () => {
    page({ over: { state: 'archived' } });
    expect(ARCHIVED_LOCK).toContain('Bring it back as a draft');
    expect(bar().getByRole('button', { name: 'Bring back as a draft' })).toBeInTheDocument();
    expect(screen.queryByText(/Restore/)).not.toBeInTheDocument();
  });

  it('calls a price typed in the size table a price, when the price is all of the row', async () => {
    const run = page();
    await run.settle();
    type('Price of size 12', '900');
    fireEvent.click(bar().getByRole('button', { name: 'Preview' }));
    expect(screen.getByRole('dialog', { name: 'Price not saved' })).toBeInTheDocument();
  });

  it('counts rows and prices together as changes', () => {
    expect(typedTitle({ rows: 1, prices: 1, photos: 0, words: 0 })).toBe('2 changes not saved');
    expect(typedTitle({ rows: 2, prices: 0, photos: 0, words: 0 })).toBe('2 rows not saved');
  });

  it('lists a size an Editor ticked before the product went live, to be discarded', async () => {
    const run = page({ role: 'catalog_editor' });
    await run.settle();
    fireEvent.click(box('Make size 14'));
    type('How many of size 14', '3');
    run.redraw({ state: 'published' });
    await run.settle();
    const left = screen.getByRole('group', { name: 'Not saved' });
    expect(within(left).getByText('14: how many 3', { exact: false })).toBeInTheDocument();
    expect(screen.queryByText('1 row changed')).not.toBeInTheDocument();
    press('Save sizes');
    await run.settle();
    expect(run.saveTable).not.toHaveBeenCalled();
    fireEvent.click(within(left).getByRole('button', { name: /^Discard .*14$/ }));
    expect(screen.queryByRole('group', { name: 'Not saved' })).not.toBeInTheDocument();
    expect(box('Make size 14').checked).toBe(false);
  });

  it('scrolls to the named section on arrival, and not again when it starts afresh', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    try {
      window.location.hash = '#section-sizes';
      const run = page();
      await run.settle();
      expect(scroll).toHaveBeenCalledTimes(1);
      // Refused as archived, then brought back: saving starts afresh, and every section with it.
      type('Name', 'Kada, new');
      fireEvent.blur(box('Name'));
      await run.answer({ status: 'moved', state: 'archived' } as never);
      run.redraw({ state: 'archived', version: 3 });
      await run.settle();
      run.redraw({ state: 'draft', version: 4 });
      await run.settle();
      expect(scroll).toHaveBeenCalledTimes(1);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it('reads the page again when a person comes back to it while a price waits', async () => {
    const run = page({
      role: 'manager',
      over: { sizes: [size('12', { quantity: 2 })], pendingPriceRequests: [{ targetType: 'size', targetId: 'z12', price: { finalPaise: 90000 } }] } as unknown as Partial<ProductView>,
    });
    await run.settle();
    router.refresh.mockClear();
    run.mayStillSave.mockClear();
    // Both are told of one return.
    act(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await run.settle();
    expect(run.mayStillSave).toHaveBeenCalledTimes(1);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  const whileWaiting = async () => {
    const run = page({
      role: 'manager',
      over: { sizes: [size('12', { quantity: 2 })], pendingPriceRequests: [{ targetType: 'size', targetId: 'z12', price: { finalPaise: 90000 } }] } as unknown as Partial<ProductView>,
    });
    await run.settle();
    router.refresh.mockClear();
    run.mayStillSave.mockClear();
    const comeBack = async () => {
      act(() => void window.dispatchEvent(new Event('focus')));
      await run.settle();
    };
    return { run, comeBack };
  };

  it('does not read it again for someone signed out, or when nothing answers', async () => {
    const { run, comeBack } = await whileWaiting();
    run.mayStillSave.mockResolvedValueOnce({ ok: false, reason: 'signed_out', message: 'You are signed out.' });
    await comeBack();
    run.mayStillSave.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await comeBack();
    expect(router.refresh).not.toHaveBeenCalled();
    await comeBack();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('does not ask while offline, and reads once the network is back', async () => {
    const { run, comeBack } = await whileWaiting();
    run.online.set(false);
    await comeBack();
    expect(run.mayStillSave).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
    run.online.set(true);
    await run.settle();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('does not read it again under an open sheet', async () => {
    const { comeBack } = await whileWaiting();
    const sheet = document.body.appendChild(document.createElement('dialog'));
    sheet.setAttribute('open', '');
    await comeBack();
    expect(router.refresh).not.toHaveBeenCalled();
    sheet.remove();
    await comeBack();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('does not publish while a photo is still being sent, and says so', async () => {
    const piece = { ...view.pieces[0]!, price: { beforeGstPaise: 1000, finalPaise: 1000, handSet: true, input: { gst: { enabled: false } } }, state: 'available' };
    const run = setup({
      over: {
        description: 'A kada',
        careInstructions: 'Wipe',
        photos: [{ id: 'p1', alt: 'Front', pieceId: null, src: '/x.webp', width: 4, height: 4 }],
        pieces: [piece],
      } as unknown as Partial<ProductView>,
    });
    await run.settle();
    run.photos.finish.mockImplementation(() => new Promise(() => {}));
    const section = within(document.getElementById('section-photos')!);
    fireEvent.change(section.getByLabelText('Choose'), { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    await tick();
    fireEvent.click(bar().getByRole('button', { name: 'Publish' }));
    fireEvent.click(screen.getByRole('button', { name: 'Publish without saving' }));
    await run.settle();
    expect(run.act).not.toHaveBeenCalled();
    expect(bar().getByRole('alert')).toHaveTextContent('A photo is still uploading, so nothing was published');
  });

  it('never sends a photo twice when the answer to it was lost', async () => {
    const run = page({ over: { photos: [] } });
    await run.settle();
    run.photos.finish.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const section = within(document.getElementById('section-photos')!);
    fireEvent.change(section.getByLabelText('Choose'), { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    for (let i = 0; i < 4; i += 1) {
      await run.settle();
      await tick();
    }
    expect(section.getByText(/a\.jpg: No answer came, so it may be there already/)).toBeInTheDocument();
    expect(section.queryByRole('button', { name: /again/i })).not.toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalled();
    expect(run.photos.request).toHaveBeenCalledTimes(1);
  });
});

describe('a lost answer to a photo, with the network gone', () => {
  it('reads the page only once the network is back, and keeps what it said', async () => {
    const run = page({ over: { photos: [] } });
    await run.settle();
    router.refresh.mockClear();
    run.photos.finish.mockImplementationOnce(() => {
      run.online.set(false);
      return Promise.reject(new TypeError('Failed to fetch'));
    });
    const section = within(document.getElementById('section-photos')!);
    fireEvent.change(section.getByLabelText('Choose'), { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    for (let i = 0; i < 4; i += 1) {
      await run.settle();
      await tick();
    }
    expect(router.refresh).not.toHaveBeenCalled();
    run.online.set(true);
    await run.settle();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(section.getByText(/a\.jpg: No answer came/)).toBeInTheDocument();
  });
});
