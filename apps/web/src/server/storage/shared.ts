/** What every photo store does. Keys are made by the server only. */
export interface PhotoStorage {
  /** A link for one `PUT` of this key with this type and length, valid for ten minutes. */
  createUpload(key: string, contentType: string, bytes: number): Promise<{ url: string; headers: Record<string, string> }>;
  /** `null` when there is no such file. */
  size(key: string): Promise<number | null>;
  /**
   * Stops and throws `StorageTooLarge` as soon as more than `maxBytes` arrive, so a file replaced
   * after it was measured can never be held in full.
   */
  read(key: string, maxBytes: number): Promise<Buffer>;
  write(key: string, body: Buffer, contentType: string): Promise<void>;
  /** Removing a file that is not there succeeds. */
  remove(key: string): Promise<void>;
}

export const UPLOAD_LINK_SECONDS = 10 * 60;

/** Safe to log: never holds a link, a secret, a folder path or a provider's reply. */
export class StorageError extends Error {
  constructor(operation: string, reason: string) {
    super(`photo storage: ${operation} failed (${reason})`);
    this.name = 'StorageError';
  }
}

/** The file is longer than the reader allowed. Nothing past the limit was kept. */
export class StorageTooLarge extends StorageError {
  constructor() {
    super('read', 'larger than allowed');
    this.name = 'StorageTooLarge';
  }
}

export function assertLimit(maxBytes: number): void {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new StorageError('read', 'invalid limit');
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** `pending/<uuid>` or `photos/<productId>/<uuid>/<width>.webp`, and nothing else. */
const KEY = new RegExp(`^(?:pending/${UUID}|photos/${UUID}/${UUID}/[1-9][0-9]{0,4}\\.webp)$`);

export function isStorageKey(key: string): boolean {
  return KEY.test(key);
}

export function assertKey(operation: string, key: string): void {
  if (!isStorageKey(key)) throw new StorageError(operation, 'invalid key');
}

export function assertUpload(key: string, contentType: string, bytes: number): void {
  assertKey('createUpload', key);
  if (!/^[a-z]+\/[a-z0-9.+-]+$/.test(contentType)) throw new StorageError('createUpload', 'invalid content type');
  if (!Number.isSafeInteger(bytes) || bytes < 1) throw new StorageError('createUpload', 'invalid size');
}
