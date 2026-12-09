import { AwsClient, AwsV4Signer } from 'aws4fetch';
import { assertKey, assertLimit, assertUpload, StorageError, StorageTooLarge, UPLOAD_LINK_SECONDS, type PhotoStorage } from './shared';

export interface R2Settings {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

const TIMEOUT_MS = 30_000;
/** Cloudflare's names for the S3-compatible API. */
const SIGNING = { service: 's3', region: 'auto' } as const;

/** The body, read piece by piece; cancelled as soon as more than `maxBytes` have arrived. */
async function readBounded(response: Response, maxBytes: number): Promise<Buffer> {
  const stated = response.headers.get('content-length');
  if (stated && /^[0-9]+$/.test(stated) && Number(stated) > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new StorageTooLarge();
  }
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new StorageTooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, total);
}

export function r2Storage({ accountId, bucket, accessKeyId, secretAccessKey }: R2Settings): PhotoStorage {
  // Both go into the address, so neither may contain anything that would change it.
  if (!/^[A-Za-z0-9-]+$/.test(accountId)) throw new StorageError('setup', 'invalid R2_ACCOUNT_ID');
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) throw new StorageError('setup', 'invalid R2_BUCKET');

  const base = `https://${accountId}.r2.cloudflarestorage.com/${bucket}`; // allow-hardcoded: R2's fixed S3 host
  const client = new AwsClient({ accessKeyId, secretAccessKey, ...SIGNING, retries: 2 });

  /** A signed request from this server. Failures carry the status only, never the request or reply. */
  async function send<T>(
    operation: string,
    key: string,
    init: RequestInit,
    handle: (response: Response) => Promise<T> | T,
  ): Promise<T> {
    assertKey(operation, key);
    try {
      const response = await client.fetch(`${base}/${key}`, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
      return await handle(response);
    } catch (error) {
      throw error instanceof StorageError ? error : new StorageError(operation, 'storage not reached');
    }
  }

  function expectOk(operation: string, response: Response): void {
    if (!response.ok) throw new StorageError(operation, `status ${response.status}`);
  }

  return {
    /**
     * A query-signed `PUT` (R2 has no form `POST`). Type and length are both signed; Cloudflare
     * documents the type check only, so the server must still check the stored size.
     */
    async createUpload(key, contentType, bytes) {
      assertUpload(key, contentType, bytes);
      const signed = await new AwsV4Signer({
        url: `${base}/${key}?X-Amz-Expires=${UPLOAD_LINK_SECONDS}`,
        method: 'PUT',
        headers: { 'content-type': contentType, 'content-length': String(bytes) },
        accessKeyId,
        secretAccessKey,
        ...SIGNING,
        signQuery: true,
        // Without this the library leaves content-type and content-length unsigned.
        allHeaders: true,
      }).sign();
      // A browser sets content-length itself and does not let a page set it.
      return { url: signed.url.toString(), headers: { 'content-type': contentType } };
    },
    size: (key) =>
      send('size', key, { method: 'HEAD' }, (response) => {
        if (response.status === 404) return null;
        expectOk('size', response);
        const length = response.headers.get('content-length');
        if (!length || !/^[0-9]+$/.test(length)) throw new StorageError('size', 'no length given');
        return Number(length);
      }),
    read: (key, maxBytes) => {
      assertLimit(maxBytes);
      // The range asks for one byte past the limit, but the reading below does not rely on it.
      return send('read', key, { method: 'GET', headers: { range: `bytes=0-${maxBytes}` } }, async (response) => {
        expectOk('read', response);
        return readBounded(response, maxBytes);
      });
    },
    write: (key, body, contentType) =>
      send(
        'write',
        key,
        { method: 'PUT', headers: { 'content-type': contentType }, body: new Uint8Array(body) },
        (response) => expectOk('write', response),
      ),
    remove: (key) => send('remove', key, { method: 'DELETE' }, (response) => expectOk('remove', response)),
  };
}
