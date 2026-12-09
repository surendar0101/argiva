import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../lib/refusal-messages';
import type { ProductPhotoView } from '../../../server/admin/product-reads';
import type { PricingFormState } from '../form-state';
import { product } from './fixtures';
import { uploadPhoto, type FinishAnswer, type UploadProblem, type UploadRequest, type UploadTicket } from './photos-flow';
import { PhotosStep, type PhotoStepActions } from './photos-step';

vi.mock('../navigate', () => ({ reloadPage: vi.fn() }));
afterEach(cleanup);

const photo = (id: string, pieceId: string | null = null): ProductPhotoView => ({
  id,
  pieceId,
  alt: `Kada ${id}`,
  src: `/admin/photo-files/photos/p1/${id}/400.webp`,
  width: 400,
  height: 300,
});
const file = (name: string, type = 'image/jpeg', bytes = 4) => new File([new Uint8Array(bytes)], name, { type });
const target = { productId: 'p1', pieceId: null, replacesPhotoId: null };

const ticket: UploadTicket = { status: 'ready', uploadId: 'up1', url: 'https://storage.test/put?sig=1', headers: { 'content-type': 'image/jpeg' } };
const done: PricingFormState = { status: 'saved', message: 'Photo saved.' };

describe('one upload', () => {
  const actions = () => ({
    request: vi.fn<(input: UploadRequest) => Promise<UploadTicket>>().mockResolvedValue(ticket),
    finish: vi.fn<(id: string) => Promise<FinishAnswer>>().mockResolvedValue(done),
    cancel: vi.fn<(id: string) => Promise<void>>().mockResolvedValue(undefined),
    pause: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  });
  const send = (server: ReturnType<typeof actions>, put: typeof fetch = vi.fn().mockResolvedValue({ ok: true })) =>
    uploadPhoto(file('a.jpg'), target, server, () => {}, put);

  it('asks, puts the file with exactly the returned headers and no credentials, then finishes', async () => {
    const server = actions();
    const put = vi.fn().mockResolvedValue({ ok: true });
    const stages: string[] = [];
    const chosen = file('ring.jpg');
    expect(await uploadPhoto(chosen, target, server, (stage) => stages.push(stage), put)).toBeNull();
    expect(server.request).toHaveBeenCalledWith({ ...target, contentType: 'image/jpeg', bytes: 4 });
    expect(put).toHaveBeenCalledWith(ticket.status === 'ready' && ticket.url, {
      method: 'PUT',
      headers: { 'content-type': 'image/jpeg' },
      body: chosen,
      credentials: 'omit',
    });
    expect(server.finish).toHaveBeenCalledWith('up1');
    expect(stages).toEqual(['preparing', 'uploading', 'checking and saving']);
  });

  it.each([
    ['a HEIC photo', file('a.heic', 'image/heic'), MESSAGES.photo_type],
    ['a file of no known type', file('a', ''), MESSAGES.photo_type],
    ['one over 10 MB', file('big.jpg', 'image/jpeg', 10 * 1024 * 1024 + 1), MESSAGES.photo_too_large],
    ['an empty one', file('none.jpg', 'image/jpeg', 0), 'This file is empty. Choose another photo.'],
  ])('refuses %s in the browser, sending nothing', async (_name, chosen, message) => {
    const server = actions();
    const put = vi.fn();
    expect(await uploadPhoto(chosen, target, server, () => {}, put)).toEqual({ message });
    expect(server.request).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it('says why when asking or finishing fails', async () => {
    const server = actions();
    server.request.mockResolvedValueOnce({ status: 'error', message: MESSAGES.too_many_photos });
    const put = vi.fn();
    expect(await send(server, put)).toEqual({ message: MESSAGES.too_many_photos });
    expect(put).not.toHaveBeenCalled();
    server.finish.mockResolvedValueOnce({ status: 'error', message: MESSAGES.photo_unreadable });
    expect(await send(server)).toEqual({ message: MESSAGES.photo_unreadable });
    server.finish.mockRejectedValueOnce(new Error('network'));
    expect(await send(server)).toEqual({
      message: 'The site could not be reached. Check your connection, reload the page to see whether the photo was saved, and try again.',
    });
    expect(server.cancel).not.toHaveBeenCalled();
  });

  it.each([
    ['is refused', vi.fn().mockResolvedValue({ ok: false })],
    ['never arrives', vi.fn().mockRejectedValue(new TypeError('offline'))],
  ])('gives the upload up when the file %s, so it holds no place', async (_how, put) => {
    const server = actions();
    expect(await send(server, put)).toEqual({ message: MESSAGES.upload_failed });
    expect(server.cancel).toHaveBeenCalledWith('up1');
    expect(server.finish).not.toHaveBeenCalled();
    // Giving up may fail too, when offline: the reason shown stays.
    server.cancel.mockRejectedValueOnce(new Error('offline'));
    expect(await send(server, put)).toEqual({ message: MESSAGES.upload_failed });
  });

  const busy: FinishAnswer = { status: 'error', message: 'Busy.', retry: true };

  it('finishes the same upload once more by itself when the server is busy', async () => {
    const server = actions();
    server.finish.mockResolvedValueOnce(busy);
    expect(await send(server)).toBeNull();
    expect(server.pause).toHaveBeenCalledTimes(1);
    expect(server.finish.mock.calls).toEqual([['up1'], ['up1']]);
    expect(server.request).toHaveBeenCalledTimes(1);
  });

  it('then offers to try again with the same upload, or to give it up', async () => {
    const server = actions();
    server.finish.mockResolvedValue(busy);
    const problem = (await send(server))!;
    expect(problem.message).toBe('Busy.');
    expect(server.finish).toHaveBeenCalledTimes(2);
    server.finish.mockResolvedValue(done);
    expect(await problem.retry!(() => {})).toBeNull();
    expect(server.finish).toHaveBeenLastCalledWith('up1');
    expect(server.request).toHaveBeenCalledTimes(1);
    await problem.discard!();
    expect(server.cancel).toHaveBeenCalledWith('up1');
  });

  it('lets a redirect to sign-in through', async () => {
    const server = actions();
    const redirect = Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;push;/admin/sign-in;303;' });
    server.request.mockRejectedValue(redirect);
    await expect(uploadPhoto(file('a.jpg'), target, server, () => {}, vi.fn())).rejects.toBe(redirect);
  });
});

const answer = (message: string) => vi.fn<(data: FormData) => Promise<PricingFormState>>().mockResolvedValue({ status: 'saved', message });
const stepActions = () => ({
  upload: vi.fn<PhotoStepActions['upload']>().mockResolvedValue(null),
  reorder: answer('Order saved.'),
  remove: answer('Photo removed.'),
  saveAlt: answer('Description saved.'),
});
const sent = (spy: ReturnType<typeof answer>) => Object.fromEntries(spy.mock.calls.at(-1)![0]);

function show(over: Partial<typeof product> = {}, props: { editable?: boolean; uploadsOn?: boolean } = {}) {
  const actions = stepActions();
  const shown = { ...product, photos: [photo('a'), photo('b'), photo('c', 'x1')], ...over };
  const view = render(<PhotosStep product={shown} editable={props.editable ?? true} uploadsOn={props.uploadsOn ?? true} actions={actions} next={null} />);
  return { actions, shown, view };
}
const own = () => within(screen.getByRole('region', { name: 'Product photos' }));
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('the photo step', () => {
  it('shows each photo at its stored size, the first as the main one, with a labelled picker', () => {
    show();
    const images = own().getAllByRole('img');
    expect(images.map((image) => image.getAttribute('src'))).toEqual([photo('a').src, photo('b').src]);
    expect(images[0]).toHaveAttribute('width', '400');
    expect(images[0]).toHaveAttribute('height', '300');
    expect(images[0]).toHaveAccessibleName('Kada a');
    expect(own().getByRole('heading', { name: 'Photo 1: the main photo' })).toBeInTheDocument();
    expect(own().getByRole('heading', { name: 'Photo 2' })).toBeInTheDocument();
    const picker = own().getByLabelText('Add photos');
    expect(picker).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
    expect(picker).toHaveAttribute('multiple');
    expect(picker).not.toHaveAttribute('capture');
    expect(picker).toHaveAccessibleDescription(/JPEG, PNG or WebP.*10 MB.*camera/);
  });

  it('uploads one file at a time; a failed one says why and leaves the photos and typed text alone', async () => {
    const { actions } = show();
    let finishFirst!: (value: UploadProblem | null) => void;
    actions.upload.mockImplementationOnce((_file, _target, onStage) => {
      onStage('uploading');
      return new Promise((resolve) => (finishFirst = resolve));
    });
    actions.upload.mockResolvedValueOnce({ message: MESSAGES.photo_unreadable });
    await userEvent.clear(screen.getByLabelText('Description of photo 2'));
    await userEvent.type(screen.getByLabelText('Description of photo 2'), 'Typed but not saved');
    await userEvent.upload(own().getByLabelText('Add photos'), [file('one.jpg'), file('two.jpg')]);

    expect(own().getByText('Photo 1 of 2, one.jpg: uploading…')).toHaveAttribute('role', 'status');
    expect(actions.upload).toHaveBeenCalledTimes(1);
    finishFirst(null);
    await waitFor(() => expect(own().getByText('Added 1 of 2 photos.')).toBeInTheDocument());
    expect(actions.upload).toHaveBeenCalledTimes(2);
    expect(actions.upload.mock.calls[1]![1]).toEqual(target);
    expect(own().getByRole('alert')).toHaveTextContent(`two.jpg: ${MESSAGES.photo_unreadable}`);
    expect(screen.getByLabelText('Description of photo 2')).toHaveValue('Typed but not saved');
    expect(own().getAllByRole('img')).toHaveLength(2);
  });

  it('moves with buttons, which stay in place at the ends', async () => {
    const { actions } = show();
    expect(screen.getByRole('button', { name: 'Move photo 1 up' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Move photo 2 down' })).toHaveAttribute('aria-disabled', 'true');
    await click('Move photo 1 up');
    expect(actions.reorder).not.toHaveBeenCalled();
    await click('Move photo 2 up');
    expect(sent(actions.reorder)).toEqual({ productId: 'p1', pieceId: '', expectedVersion: '2', photoIds: 'b,a' });
    expect(await screen.findByText('Order saved. That photo is now photo 1 of 2.')).toBeInTheDocument();
    // Focus stays with the button used, so the photo can be moved again.
    expect(screen.getByRole('button', { name: 'Move photo 2 up' })).toHaveFocus();
  });

  it('keeps focus on the moved photo’s button once the new order arrives', async () => {
    const actions = stepActions();
    const shown = { ...product, photos: [photo('a'), photo('b'), photo('c')] };
    const screenFor = (photos: typeof shown.photos) => (
      <PhotosStep product={{ ...shown, photos }} editable uploadsOn actions={actions} next={null} />
    );
    const view = render(screenFor(shown.photos));
    await click('Move photo 2 down');
    await screen.findByText('Order saved. That photo is now photo 3 of 3.');
    view.rerender(screenFor([photo('a'), photo('c'), photo('b')]));
    expect(screen.getByRole('button', { name: 'Move photo 3 down' })).toHaveFocus();
  });

  it('takes no focus when it appears, even in strict mode', () => {
    render(
      <StrictMode>
        <PhotosStep product={{ ...product, photos: [photo('a'), photo('b')] }} editable uploadsOn actions={stepActions()} next={null} />
      </StrictMode>,
    );
    expect(document.body).toHaveFocus();
  });

  it('offers Try again for a file the server was too busy to save', async () => {
    const { actions } = show();
    const retry = vi.fn().mockResolvedValueOnce({ message: 'Still busy.' }).mockResolvedValueOnce(null);
    const discard = vi.fn().mockResolvedValue(undefined);
    actions.upload.mockResolvedValueOnce({ message: 'Busy.', retry, discard });
    await userEvent.upload(own().getByLabelText('Add photos'), file('one.jpg'));
    await userEvent.click(await own().findByRole('button', { name: 'Try again with one.jpg' }));
    // It failed again without its own offer, so only the reason is left.
    expect(await own().findByRole('alert')).toHaveTextContent('one.jpg: Still busy.');
    expect(actions.upload).toHaveBeenCalledTimes(1);

    actions.upload.mockResolvedValueOnce({ message: 'Busy.', retry, discard });
    await userEvent.upload(own().getByLabelText('Add photos'), file('two.jpg'));
    await userEvent.click(await own().findByRole('button', { name: 'Try again with two.jpg' }));
    expect(await own().findByText('Saved two.jpg.')).toBeInTheDocument();
    expect(own().queryByRole('alert')).not.toBeInTheDocument();
    expect(discard).not.toHaveBeenCalled();
  });

  it('gives up a waiting upload when other files are chosen instead', async () => {
    const { actions } = show();
    const discard = vi.fn().mockResolvedValue(undefined);
    actions.upload.mockResolvedValueOnce({ message: 'Busy.', retry: vi.fn(), discard });
    await userEvent.upload(own().getByLabelText('Add photos'), file('one.jpg'));
    await own().findByRole('button', { name: 'Try again with one.jpg' });
    await userEvent.upload(own().getByLabelText('Add photos'), file('two.jpg'));
    await waitFor(() => expect(actions.upload).toHaveBeenCalledTimes(2));
    expect(discard).toHaveBeenCalledTimes(1);
  });

  it('removes only after a confirmation', async () => {
    const { actions } = show();
    await click('Remove photo 2');
    expect(screen.getByRole('button', { name: 'Keep photo 2' })).toHaveFocus();
    await click('Keep photo 2');
    expect(actions.remove).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Remove photo 2' })).toHaveFocus();
    await click('Remove photo 2');
    await click('Yes, remove photo 2');
    expect(sent(actions.remove)).toEqual({ photoId: 'b', expectedVersion: '2' });
    expect(await screen.findByText('Photo removed.')).toHaveFocus();
  });

  it('saves a description and replaces one photo', async () => {
    const { actions } = show();
    await userEvent.clear(screen.getByLabelText('Description of photo 1'));
    await userEvent.type(screen.getByLabelText('Description of photo 1'), 'Front view');
    await click('Save description of photo 1');
    expect(sent(actions.saveAlt)).toEqual({ photoId: 'a', expectedVersion: '2', alt: 'Front view' });
    const replacement = file('new.jpg');
    await userEvent.upload(screen.getByLabelText('Replace photo 2'), replacement);
    expect(actions.upload).toHaveBeenCalledWith(replacement, { ...target, replacesPhotoId: 'b' }, expect.any(Function));
    expect(await screen.findByText('Replaced photo 2.')).toBeInTheDocument();
  });

  it('takes photos for a single piece', async () => {
    const { actions } = show();
    await userEvent.click(screen.getByText('Photos of K-1-1 (1 of 5)'));
    const chosen = file('piece.jpg');
    await userEvent.upload(screen.getByLabelText('Add photos of K-1-1'), chosen);
    expect(actions.upload).toHaveBeenCalledWith(chosen, { ...target, pieceId: 'x1' }, expect.any(Function));
    expect(screen.getByRole('button', { name: 'Remove photo 1 of K-1-1' })).toBeInTheDocument();
  });

  it('offers no more at 5 but still replaces', () => {
    show({ photos: ['a', 'b', 'c', 'd', 'e'].map((id) => photo(id)) });
    expect(own().queryByLabelText('Add photos')).not.toBeInTheDocument();
    expect(own().getByText('There are 5 photos, the most allowed. Remove or replace one.')).toBeInTheDocument();
    expect(screen.getByLabelText('Replace photo 5')).toBeInTheDocument();
  });

  it('says why when uploading is off, and still shows and arranges the photos', () => {
    show({}, { uploadsOn: false });
    expect(screen.getByText(MESSAGES.photos_off)).toBeInTheDocument();
    expect(own().getAllByRole('img')).toHaveLength(2);
    expect(screen.queryByLabelText(/Add photos|Replace photo/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove photo 1' })).toBeInTheDocument();
  });

  it('is read-only for someone who may not change them', () => {
    const { view } = show({ state: 'published' }, { editable: false });
    expect(screen.getByText('This product is published. Only the Owner and Managers can change its photos.')).toBeInTheDocument();
    expect(own().getAllByRole('img')).toHaveLength(2);
    // Shown once more as text, which is not read out twice.
    expect(own().getByText('Kada a')).toHaveAttribute('aria-hidden', 'true');
    expect(own().getByRole('img', { name: 'Kada a' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(view.container.querySelector('input')).toBeNull();
  });
});
