// How many finished uploads this server is reading or processing. Photos are processed one at a time,
// and each waiting one holds up to 10 MB in memory, so beyond a few the answer is "busy".

export const MAX_WAITING_PHOTOS = 3;

// Held on globalThis because the server can load more than one copy of this module.
const state = globalThis as { argivaPhotosWaiting?: number };

/** False when too many are already waiting; otherwise takes a place, to be given back with `leavePhotoQueue`. */
export function enterPhotoQueue(): boolean {
  const waiting = state.argivaPhotosWaiting ?? 0;
  if (waiting >= MAX_WAITING_PHOTOS) return false;
  state.argivaPhotosWaiting = waiting + 1;
  return true;
}

export function leavePhotoQueue(): void {
  state.argivaPhotosWaiting = Math.max(0, (state.argivaPhotosWaiting ?? 0) - 1);
}
