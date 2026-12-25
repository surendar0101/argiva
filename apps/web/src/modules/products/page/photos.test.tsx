import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { product as view } from '../../../components/admin/products/fixtures';
import { MESSAGES } from '../../../lib/refusal-messages';
import { openPageUnsaved } from '../../../lib/unsaved-changes';
import { setup } from './test-page';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), back: vi.fn() }) }));

const photo = (id: string, alt: string, pieceId: string | null = null) => ({ id, alt, pieceId, src: `/admin/photo-files/${id}.webp`, width: 400, height: 400 });
const two = [photo('p1', 'Front'), photo('p2', 'Side')];
const jpeg = (name = 'ring.jpg', size = 10) => new File([new Uint8Array(size)], name, { type: 'image/jpeg' });

const section = () => within(document.getElementById('section-photos')!);
const pick = (label: string, ...files: File[]) => fireEvent.change(section().getByLabelText(label), { target: { files } });
const options = (number: number) => fireEvent.click(section().getByRole('button', { name: `Options for photo ${number}` }));
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const tick = () => act(() => new Promise<void>((done) => setTimeout(done, 0)));
const settle = async (page: ReturnType<typeof setup>) => {
  for (let i = 0; i < 4; i += 1) {
    await page.settle();
    await tick();
  }
};

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 200 }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('photos on the product page', () => {
  it('shows the photos, how many of 5, and marks the first as main', () => {
    setup({ over: { photos: two } });
    expect(section().getByText('2 of 5')).toBeInTheDocument();
    const tiles = section().getAllByRole('listitem');
    expect(within(tiles[0]!).getByText('MAIN')).toBeInTheDocument();
    expect(within(tiles[1]!).queryByText('MAIN')).toBeNull();
    expect(section().getByRole('img', { name: 'Side' })).toBeInTheDocument();
  });

  it('starts the upload on pick, shows progress and counts it as unsaved until saved', async () => {
    const page = setup({ over: { photos: [] } });
    let finish!: () => void;
    page.photos.finish.mockImplementation(() => new Promise((done) => (finish = () => done({ status: 'saved', message: 'Photo saved.' }))));
    pick('Choose', jpeg());
    await settle(page);
    expect(page.photos.request).toHaveBeenCalledWith(expect.objectContaining({ pieceId: null, replacesPhotoId: null }));
    expect(section().getByText('Checking and saving…')).toBeInTheDocument();
    expect(openPageUnsaved().length).toBe(1);
    act(() => finish());
    await settle(page);
    expect(openPageUnsaved().length).toBe(0);
  });

  it('refuses in plain words without sending', async () => {
    const page = setup({ over: { photos: [] } });
    pick('Choose', new File(['x'], 'bill.pdf', { type: 'application/pdf' }), jpeg('big.jpg', 14 * 1024 * 1024));
    await settle(page);
    expect(section().getByText('bill.pdf: This file is not a photo (JPEG, PNG or WebP). HEIC and PDF cannot be used.')).toBeInTheDocument();
    expect(section().getByText('big.jpg: Too big: 14 MB. The limit is 10 MB')).toBeInTheDocument();
    expect(page.photos.request).not.toHaveBeenCalled();
    expect(openPageUnsaved().length).toBe(0);
  });

  it('says a file the server can never take is refused, and does not keep it', async () => {
    const page = setup({ over: { photos: [] } });
    page.photos.finish.mockResolvedValueOnce({ status: 'error', message: MESSAGES.photo_unreadable });
    await settle(page);
    pick('Choose', jpeg('notes.jpg'));
    await settle(page);
    expect(section().getByText(`notes.jpg: ${MESSAGES.photo_unreadable}`)).toBeInTheDocument();
    expect(section().queryByRole('button', { name: /notes.jpg/ })).toBeNull();
    expect(openPageUnsaved().length).toBe(0);
  });

  it('takes no more than 5', async () => {
    const page = setup({ over: { photos: [1, 2, 3, 4].map((n) => photo(`p${n}`, `n${n}`)) } });
    page.photos.request.mockImplementation(() => new Promise(() => {}));
    pick('Choose', jpeg('a.jpg'), jpeg('b.jpg'));
    await settle(page);
    expect(section().getByText('b.jpg: 5 photos already. Remove one to add another')).toBeInTheDocument();
    expect(page.photos.request).toHaveBeenCalledTimes(1);
  });

  it('keeps the photo when the sign-in has ended, and sends it on Try again', async () => {
    const page = setup({ over: { photos: [] } });
    page.mayStillSave.mockResolvedValueOnce({ ok: false, reason: 'signed_out', message: 'You are signed out.' });
    pick('Choose', jpeg());
    await settle(page);
    expect(page.photos.request).not.toHaveBeenCalled();
    expect(section().getByText('You are signed out.')).toBeInTheDocument();
    expect(section().getByRole('link', { name: 'Sign in again' })).toBeInTheDocument();
    expect(openPageUnsaved().length).toBe(1);
    press('Try again with ring.jpg');
    await settle(page);
    expect(page.photos.finish).toHaveBeenCalled();
    expect(openPageUnsaved().length).toBe(0);
  });

  it('waits for the network', async () => {
    const page = setup({ over: { photos: [] } });
    act(() => page.online.set(false));
    pick('Choose', jpeg());
    await settle(page);
    expect(section().getByText('Waiting for network.')).toBeInTheDocument();
    expect(page.photos.request).not.toHaveBeenCalled();
    act(() => page.online.set(true));
    press('Try again with ring.jpg');
    await settle(page);
    expect(page.photos.finish).toHaveBeenCalled();
  });

  it('moves a photo with the version the page holds, and the next move uses the new one', async () => {
    const page = setup({ over: { photos: two } });
    await settle(page);
    options(2);
    press('Move photo 2 earlier');
    await settle(page);
    const sent = page.photos.reorder.mock.calls[0]![0];
    expect([sent.get('photoIds'), sent.get('expectedVersion')]).toEqual(['p2,p1', String(view.version)]);
    expect(section().getByText('That photo is now photo 1 of 2.')).toBeInTheDocument();
    expect(section().getAllByRole('img')[0]).toHaveAccessibleName('Side');
    press('Move photo 1 later');
    await settle(page);
    expect(page.photos.reorder.mock.calls[1]![0].get('expectedVersion')).toBe(String(view.version + 1));
  });

  it('moves a photo by dragging it onto another', async () => {
    const page = setup({ over: { photos: two } });
    await settle(page);
    const tiles = () => section().getAllByRole('listitem');
    fireEvent.dragStart(tiles()[1]!);
    fireEvent.dragOver(tiles()[0]!);
    fireEvent.drop(tiles()[0]!);
    await settle(page);
    expect(page.photos.reorder.mock.calls[0]![0].get('photoIds')).toBe('p2,p1');
  });

  it('asks before removing', async () => {
    const page = setup({ over: { photos: two } });
    await settle(page);
    options(2);
    press('Remove photo 2');
    expect(page.photos.remove).not.toHaveBeenCalled();
    press('Yes, remove photo 2');
    await settle(page);
    expect(page.photos.remove.mock.calls[0]![0].get('photoId')).toBe('p2');
    expect(section().getAllByRole('img')).toHaveLength(1);
  });

  it('keeps a typed description, counts it, and keeps it when the save is refused', async () => {
    const page = setup({ over: { photos: two } });
    await settle(page);
    options(2);
    fireEvent.change(section().getByLabelText('Description of photo 2'), { target: { value: 'From the left' } });
    expect(openPageUnsaved().length).toBe(1);
    options(2);
    expect(section().getByText('Description not saved')).toBeInTheDocument();
    options(2);
    expect(section().getByLabelText('Description of photo 2')).toHaveValue('From the left');
    page.photos.saveAlt.mockResolvedValueOnce({ status: 'error', message: 'Someone else changed this.' });
    press('Save description');
    await settle(page);
    expect(section().getByText('Someone else changed this.')).toBeInTheDocument();
    expect(openPageUnsaved().length).toBe(1);
    press('Save description');
    await settle(page);
    expect(openPageUnsaved().length).toBe(0);
  });

  it('does not call a photo action when the sign-in has ended', async () => {
    const page = setup({ over: { photos: two } });
    page.mayStillSave.mockResolvedValue({ ok: false, reason: 'signed_out', message: 'You are signed out.' });
    await settle(page);
    options(2);
    press('Move photo 2 earlier');
    await settle(page);
    expect(page.photos.reorder).not.toHaveBeenCalled();
    expect(section().getByText('You are signed out.')).toBeInTheDocument();
  });

  it('asks before leaving with a description typed, and offers to save it', async () => {
    const page = setup({ over: { photos: two } });
    await settle(page);
    options(2);
    fireEvent.change(section().getByLabelText('Description of photo 2'), { target: { value: 'Left' } });
    const link = document.createElement('a');
    link.href = '/admin/products';
    document.body.append(link);
    fireEvent.click(link);
    expect(screen.getByRole('dialog', { name: '1 change not saved' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    link.remove();
  });

  it('does not call a typed description something that can no longer be saved', async () => {
    const page = setup({ over: { photos: two } });
    await settle(page);
    options(2);
    fireEvent.change(section().getByLabelText('Description of photo 2'), { target: { value: 'Side view' } });
    await settle(page);
    expect(screen.queryByRole('group', { name: 'Not saved' })).toBeNull();
  });

  it('asks before leaving during an upload, with nothing to press Save for', async () => {
    const page = setup({ over: { photos: [] } });
    page.photos.request.mockImplementation(() => new Promise(() => {}));
    pick('Choose', jpeg());
    await settle(page);
    const link = document.createElement('a');
    link.href = '/admin/products';
    document.body.append(link);
    fireEvent.click(link);
    expect(screen.getByRole('dialog', { name: '1 photo not saved' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    link.remove();
  });

  it('opens the guide by itself only the first time Take photo is used, then from its link', () => {
    setup({ over: { photos: [] } });
    const camera = section().getByLabelText<HTMLInputElement>('Take photo');
    expect(camera).toHaveAttribute('capture', 'environment');
    expect(fireEvent.click(camera)).toBe(false);
    const guide = screen.getByRole('dialog', { name: 'How to take a good photo' });
    for (const words of ['Plain background', 'White paper or cloth', 'Daylight', 'By a window, no flash', 'Something for size', 'A coin beside it shows how big it is']) {
      expect(within(guide).getByText(words)).toBeInTheDocument();
    }
    expect(within(guide).getByRole('checkbox', { name: 'Do not show again' })).toBeChecked();
    fireEvent.click(within(guide).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'How to take a good photo' })).toBeNull();
    expect(fireEvent.click(camera)).toBe(true);
    fireEvent.click(section().getByRole('button', { name: 'How to take a good photo' }));
    expect(screen.getByRole('dialog', { name: 'How to take a good photo' })).toBeInTheDocument();
  });

  it('offers no changes where this person may not make them', () => {
    setup({ role: 'catalog_editor', over: { photos: two, state: 'published' } });
    expect(section().getByText('This product is published. Only the Owner and Managers can change its photos.')).toBeInTheDocument();
    expect(section().queryByLabelText('Choose')).toBeNull();
    expect(section().queryByRole('button', { name: /Options/ })).toBeNull();
  });

  it('says why uploading is off, and still shows the photos', () => {
    setup({ uploadsOn: false, over: { photos: two } });
    expect(section().getByText(/Photo uploads are switched off/)).toBeInTheDocument();
    expect(section().getAllByRole('img')).toHaveLength(2);
    expect(section().queryByLabelText('Choose')).toBeNull();
  });

  it('brings the section named in the address into view', () => {
    const scrolled = vi.fn<(this: Element) => void>(function () {});
    Element.prototype.scrollIntoView = function () {
      scrolled.call(this);
    };
    window.history.replaceState(null, '', '#section-photos');
    setup({ over: { photos: two } });
    expect(scrolled.mock.contexts).toEqual([document.getElementById('section-photos')]);
    window.history.replaceState(null, '', window.location.pathname);
    // jsdom has none of its own.
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('manages the photos of a single piece in its row', async () => {
    const piece = { id: 'pc1', code: 'R-1', sizeId: view.sizes[0]?.id ?? 's', state: 'available' as const, weightCentigrams: 420, version: 1, priceVersion: 1, price: null, lineOverrides: [] };
    const page = setup({ over: { tracking: 'piece', pieces: [piece], photos: [photo('q1', 'Close up', 'pc1')] } });
    const summary = screen.getByText('Photos of R-1 (1 of 5)');
    const details = summary.closest('details')!;
    details.open = true;
    fireEvent(details, new Event('toggle'));
    fireEvent.change(within(details).getByLabelText('Choose'), { target: { files: [jpeg()] } });
    await settle(page);
    expect(page.photos.request).toHaveBeenCalledWith(expect.objectContaining({ pieceId: 'pc1' }));
  });

  const describe2 = (value: string) => fireEvent.change(section().getByLabelText('Description of photo 2'), { target: { value } });
  const piece = { id: 'pc1', code: 'R-1', sizeId: view.sizes[0]?.id ?? 's', state: 'available' as const, weightCentigrams: 420, version: 1, priceVersion: 1, price: null, lineOverrides: [] };
  const pieceRow = () => screen.getByText(/^Photos of R-1/).closest('details')!;
  const toggle = (open: boolean) => {
    pieceRow().open = open;
    fireEvent(pieceRow(), new Event('toggle'));
  };

  it('keeps words typed while the leaving sheet’s save is on its way', async () => {
    const page = setup({ over: { photos: two } });
    await settle(page);
    options(2);
    describe2('Left');
    let done!: () => void;
    page.photos.saveAlt.mockImplementationOnce(() => new Promise((resolve) => (done = () => resolve({ status: 'saved', message: 'ok' }))));
    const link = document.createElement('a');
    link.href = '/admin/products';
    document.body.append(link);
    fireEvent.click(link);
    press('Save changes');
    await settle(page);
    describe2('Left side, and more');
    await act(() => Promise.resolve(done()));
    await settle(page);
    expect(section().getByLabelText('Description of photo 2')).toHaveValue('Left side, and more');
    expect(openPageUnsaved().length).toBe(1);
    link.remove();
  });

  it('shows a piece’s failed upload where its photos can no longer be changed', async () => {
    const page = setup({ over: { tracking: 'piece', pieces: [piece], photos: [] } });
    page.photos.request.mockResolvedValue({ status: 'error', message: 'No room.' });
    toggle(true);
    fireEvent.change(within(pieceRow()).getByLabelText('Choose'), { target: { files: [jpeg()] } });
    await settle(page);
    page.redraw({ state: 'archived' });
    await settle(page);
    expect(within(pieceRow()).getByText('No room.')).toBeInTheDocument();
    fireEvent.click(within(pieceRow()).getByRole('button', { name: 'Discard ring.jpg' }));
    await settle(page);
    expect(openPageUnsaved().length).toBe(0);
  });

  it('does not count a description that is the stored one, also after a refresh', async () => {
    const page = setup({ over: { photos: two } });
    await settle(page);
    options(2);
    describe2('Side ');
    expect(section().getByLabelText('Description of photo 2')).toHaveValue('Side ');
    fireEvent.blur(section().getByLabelText('Description of photo 2'));
    expect(openPageUnsaved().length).toBe(0);
    describe2('From above ');
    expect(openPageUnsaved().length).toBe(1);
    page.redraw({ photos: [two[0]!, photo('p2', 'From above')] });
    await settle(page);
    expect(openPageUnsaved().length).toBe(0);
  });

  it('offers to discard words that can no longer be saved, and no Save for them', async () => {
    const page = setup({ over: { photos: two } });
    await settle(page);
    options(2);
    describe2('Left');
    page.redraw({ state: 'archived', photos: two });
    await settle(page);
    const link = document.createElement('a');
    link.href = '/admin/products';
    document.body.append(link);
    fireEvent.click(link);
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    press('Stay');
    link.remove();
    fireEvent.click(section().getByRole('button', { name: 'Discard your words for photo 2' }));
    expect(openPageUnsaved().length).toBe(0);
  });

  it('says when the photo to replace is gone, and can add it as a new one', async () => {
    const page = setup({ over: { photos: two } });
    await settle(page);
    page.photos.request.mockResolvedValueOnce({ status: 'error', message: MESSAGES.not_found });
    options(2);
    pick('Replace photo 2', jpeg());
    await settle(page);
    page.redraw({ photos: [two[0]!] });
    await settle(page);
    expect(section().getByText('The photo it was to replace is gone.')).toBeInTheDocument();
    expect(section().queryByText(/photo 0/)).toBeNull();
    expect(section().queryByRole('button', { name: 'Try again with ring.jpg' })).toBeNull();
    expect(section().getByRole('button', { name: 'Discard ring.jpg' })).toBeInTheDocument();
    press('Add as a new photo');
    await settle(page);
    expect(page.photos.request).toHaveBeenLastCalledWith(expect.objectContaining({ replacesPhotoId: null }));
  });

  it('keeps why a file was refused until it is closed, without counting it', async () => {
    const page = setup({ over: { tracking: 'piece', pieces: [piece], photos: [] } });
    page.photos.request.mockResolvedValue({ status: 'error', message: MESSAGES.photo_unreadable });
    toggle(true);
    fireEvent.change(within(pieceRow()).getByLabelText('Choose'), { target: { files: [jpeg()] } });
    toggle(false);
    await settle(page);
    expect(openPageUnsaved().length).toBe(0);
    toggle(false);
    toggle(true);
    const words = `ring.jpg: ${MESSAGES.photo_unreadable}`;
    expect(within(pieceRow()).getByText(words)).toBeInTheDocument();
    fireEvent.click(within(pieceRow()).getByRole('button', { name: 'Close this message' }));
    expect(screen.queryByText(words)).toBeNull();
  });

  it('puts the focus somewhere near after Keep, Remove and Discard', async () => {
    const page = setup({ over: { photos: two } });
    const title = () => section().getByRole('heading', { name: 'Photos' });
    await settle(page);
    options(2);
    press('Remove photo 2');
    press('Keep photo 2');
    expect(screen.getByRole('button', { name: 'Remove photo 2' })).toHaveFocus();
    press('Remove photo 2');
    press('Yes, remove photo 2');
    await settle(page);
    expect(title()).toHaveFocus();
    page.photos.request.mockResolvedValue({ status: 'error', message: 'No room.' });
    pick('Choose', jpeg());
    await settle(page);
    (document.activeElement as HTMLElement).blur();
    press('Discard ring.jpg');
    expect(title()).toHaveFocus();
  });
});

describe('photos: sending, moving and replacing', () => {
  it('shows each photo at its stored size, takes several from the picker and no focus on appearing', () => {
    setup({ over: { photos: two } });
    expect(section().getByRole('img', { name: 'Front' })).toHaveAttribute('width', '400');
    expect(section().getByRole('img', { name: 'Front' })).toHaveAttribute('height', '400');
    expect(section().getByLabelText('Choose')).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
    expect(section().getByLabelText('Choose')).toHaveAttribute('multiple');
    expect(document.body).toHaveFocus();
  });

  it('sends one photo at a time, and keeps typed words when the next one fails', async () => {
    const page = setup({ over: { photos: two } });
    await settle(page);
    options(2);
    fireEvent.change(section().getByLabelText('Description of photo 2'), { target: { value: 'Typed' } });
    let finish!: () => void;
    page.photos.finish.mockImplementationOnce(() => new Promise((done) => (finish = () => done({ status: 'saved', message: 'ok' }))));
    pick('Choose', jpeg('one.jpg'), jpeg('two.jpg'));
    await settle(page);
    expect(page.photos.request).toHaveBeenCalledTimes(1);
    page.photos.request.mockResolvedValueOnce({ status: 'error', message: 'No room.' });
    act(() => finish());
    await settle(page);
    expect(page.photos.request).toHaveBeenCalledTimes(2);
    expect(section().getByText('No room.')).toBeInTheDocument();
    expect(section().getByLabelText('Description of photo 2')).toHaveValue('Typed');
  });

  it('keeps the move buttons in place but off at the ends, and keeps the focus on the one used', async () => {
    const page = setup({ over: { photos: two } });
    await settle(page);
    options(2);
    const later = screen.getByRole('button', { name: 'Move photo 2 later' });
    expect(later).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(later);
    await settle(page);
    expect(page.photos.reorder).not.toHaveBeenCalled();
    const earlier = screen.getByRole('button', { name: 'Move photo 2 earlier' });
    earlier.focus();
    fireEvent.click(earlier);
    await settle(page);
    expect(document.activeElement).toBe(earlier);
  });

  it('replaces one photo', async () => {
    const page = setup({ over: { photos: two } });
    await settle(page);
    options(2);
    pick('Replace photo 2', jpeg('new.jpg'));
    await settle(page);
    expect(page.photos.request).toHaveBeenCalledWith(expect.objectContaining({ replacesPhotoId: 'p2' }));
    expect(page.photos.finish).toHaveBeenCalled();
    expect(openPageUnsaved().length).toBe(0);
  });

  it('tries the same upload again when the server was busy, without sending the file twice', async () => {
    const page = setup({ over: { photos: [] } });
    page.photos.finish.mockResolvedValue({ status: 'error', message: 'Busy.', retry: true });
    pick('Choose', jpeg());
    await settle(page);
    // The upload asks once more by itself before it says so.
    expect(section().getByText('Busy.')).toBeInTheDocument();
    page.photos.finish.mockResolvedValue({ status: 'saved', message: 'Photo saved.' });
    press('Try again with ring.jpg');
    await settle(page);
    expect(page.photos.request).toHaveBeenCalledTimes(1);
    expect(openPageUnsaved().length).toBe(0);
  });
});
