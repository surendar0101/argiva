// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { enterPhotoQueue, leavePhotoQueue, MAX_WAITING_PHOTOS } from './waiting';

afterEach(() => {
  (globalThis as { argivaPhotosWaiting?: number }).argivaPhotosWaiting = 0;
});

describe('the photo queue', () => {
  it('lets a few wait and then answers busy until one leaves', () => {
    for (let i = 0; i < MAX_WAITING_PHOTOS; i++) expect(enterPhotoQueue()).toBe(true);
    expect(enterPhotoQueue()).toBe(false);
    leavePhotoQueue();
    expect(enterPhotoQueue()).toBe(true);
  });

  it('never counts below zero', () => {
    leavePhotoQueue();
    leavePhotoQueue();
    for (let i = 0; i < MAX_WAITING_PHOTOS; i++) expect(enterPhotoQueue()).toBe(true);
    expect(enterPhotoQueue()).toBe(false);
  });
});
