/**
 * Where practice photos are shown from: addresses the browser makes for files chosen on this device.
 * A photo is never sent anywhere and is not kept: the addresses are given up when a photo goes, when
 * practice is reset and when the page is left.
 */
export class PhotoUrls {
  private readonly urls = new Map<string, string>();

  constructor(
    private readonly make: (file: Blob) => string = (file) => URL.createObjectURL(file),
    private readonly free: (url: string) => void = (url) => URL.revokeObjectURL(url),
  ) {}

  /** The address of a photo's picture, or '' when this page does not have it (it was not kept). */
  get(photoId: string): string {
    return this.urls.get(photoId) ?? '';
  }

  hold(photoId: string, file: Blob): void {
    this.drop(photoId);
    this.urls.set(photoId, this.make(file));
  }

  private drop(photoId: string): void {
    const url = this.urls.get(photoId);
    if (url === undefined) return;
    this.urls.delete(photoId);
    this.free(url);
  }

  /** Gives up every picture but those of these photos. */
  keepOnly(photoIds: ReadonlySet<string>): void {
    for (const id of [...this.urls.keys()]) if (!photoIds.has(id)) this.drop(id);
  }

  clear(): void {
    this.keepOnly(new Set());
  }
}
