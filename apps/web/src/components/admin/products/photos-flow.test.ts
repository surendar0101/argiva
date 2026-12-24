import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../lib/refusal-messages';
import type { PricingFormState } from '../form-state';
import { uploadPhoto, type FinishAnswer, type UploadRequest, type UploadTicket } from './photos-flow';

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
