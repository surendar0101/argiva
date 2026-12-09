// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageError, StorageTooLarge } from './shared';
import { r2Storage } from './r2';

const uuid = '3f2b8c1a-9d4e-4f6a-8b2c-1d3e5f7a9b0c';
const key = `pending/${uuid}`;
const settings = {
  accountId: 'testaccount',
  bucket: 'test-bucket',
  accessKeyId: 'test-id',
  secretAccessKey: 'test-secret-never-shown',
};
const objectUrl = `https://testaccount.r2.cloudflarestorage.com/test-bucket/${key}`;

const fetched = vi.fn<(request: Request) => Promise<Response>>();
const consoleCalls: unknown[] = [];

beforeEach(() => {
  fetched.mockReset();
  vi.stubGlobal('fetch', fetched);
  consoleCalls.length = 0;
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void consoleCalls.push(args));
  }
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  expect(consoleCalls).toEqual([]);
});

const sent = () => fetched.mock.calls[0]![0];
const expectSigned = (request: Request) => {
  expect(request.url).toBe(objectUrl);
  expect(request.headers.get('authorization')).toMatch(/^AWS4-HMAC-SHA256 Credential=test-id\/\d{8}\/auto\/s3\//);
  expect(request.headers.get('authorization')).not.toContain(settings.secretAccessKey);
};

describe('R2 upload links', () => {
  it('is a presigned PUT for the one key, valid ten minutes, without any request', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 8, 10, 0, 0) });
    const upload = await r2Storage(settings).createUpload(key, 'image/jpeg', 1234);
    const url = new URL(upload.url);

    expect(`${url.origin}${url.pathname}`).toBe(objectUrl);
    expect(url.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
    expect(url.searchParams.get('X-Amz-Date')).toBe('20261208T100000Z');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(url.searchParams.get('X-Amz-Credential')).toBe('test-id/20261208/auto/s3/aws4_request');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(upload.url).not.toContain(settings.secretAccessKey);
    // The browser sets content-length itself.
    expect(upload.headers).toEqual({ 'content-type': 'image/jpeg' });
    expect(fetched).not.toHaveBeenCalled();
  });

  it('signs the method, type and length, so changing any of them changes the signature', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 8) });
    const signature = async (type: string, bytes: number) =>
      new URL((await r2Storage(settings).createUpload(key, type, bytes)).url).searchParams.get('X-Amz-Signature');
    const first = await signature('image/jpeg', 10);

    expect(await signature('image/jpeg', 10)).toBe(first);
    expect(await signature('image/png', 10)).not.toBe(first);
    expect(await signature('image/jpeg', 11)).not.toBe(first);

    // The same inputs signed as a GET differ, so the link is bound to PUT.
    const { AwsV4Signer } = await import('aws4fetch');
    const asGet = await new AwsV4Signer({
      url: `${objectUrl}?X-Amz-Expires=600`,
      method: 'GET',
      headers: { 'content-type': 'image/jpeg', 'content-length': '10' },
      accessKeyId: settings.accessKeyId,
      secretAccessKey: settings.secretAccessKey,
      service: 's3',
      region: 'auto',
      signQuery: true,
      allHeaders: true,
    }).sign();
    expect(asGet.url.searchParams.get('X-Amz-Signature')).not.toBe(first);
  });

  it('is not made for a bad key or size', async () => {
    await expect(r2Storage(settings).createUpload('pending/../x', 'image/jpeg', 1)).rejects.toThrow(StorageError);
    await expect(r2Storage(settings).createUpload(key, 'image/jpeg', 0)).rejects.toThrow(StorageError);
  });
});

describe('R2 server requests', () => {
  it('measures with a signed HEAD', async () => {
    fetched.mockResolvedValue(new Response(null, { status: 200, headers: { 'content-length': '42' } }));
    expect(await r2Storage(settings).size(key)).toBe(42);
    expect(sent().method).toBe('HEAD');
    expectSigned(sent());
  });

  it('measures a missing file as null', async () => {
    fetched.mockResolvedValue(new Response(null, { status: 404 }));
    expect(await r2Storage(settings).size(key)).toBeNull();
  });

  it('does not guess a size that was not given', async () => {
    fetched.mockResolvedValue(new Response(null, { status: 200 }));
    await expect(r2Storage(settings).size(key)).rejects.toThrow(StorageError);
  });

  it('reads with a signed GET, asking for no more than one byte past the limit', async () => {
    fetched.mockResolvedValue(new Response('abc'));
    expect(await r2Storage(settings).read(key, 3)).toEqual(Buffer.from('abc'));
    expect(sent().method).toBe('GET');
    expect(sent().headers.get('range')).toBe('bytes=0-3');
    expectSigned(sent());
  });

  it('stops reading as soon as more than allowed arrives, even if the range is ignored', async () => {
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(1000));
      },
    });
    fetched.mockResolvedValue(new Response(endless));
    await expect(r2Storage(settings).read(key, 2500)).rejects.toThrow(StorageTooLarge);
    expect(pulled).toBeLessThan(10);
  });

  it('refuses a file whose stated length is over the limit without reading it', async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(10));
      },
    });
    fetched.mockResolvedValue(new Response(body, { headers: { 'content-length': '5000' } }));
    await expect(r2Storage(settings).read(key, 100)).rejects.toThrow(StorageTooLarge);
    expect(pulled).toBeLessThanOrEqual(1);
  });

  it('writes with a signed PUT carrying the body and type', async () => {
    fetched.mockResolvedValue(new Response(null, { status: 200 }));
    await r2Storage(settings).write(key, Buffer.from('abc'), 'image/webp');
    expect(sent().method).toBe('PUT');
    expect(sent().headers.get('content-type')).toBe('image/webp');
    expect(await sent().text()).toBe('abc');
    expectSigned(sent());
  });

  it('removes with a signed DELETE', async () => {
    fetched.mockResolvedValue(new Response(null, { status: 204 }));
    await r2Storage(settings).remove(key);
    expect(sent().method).toBe('DELETE');
    expectSigned(sent());
  });

  const operations = {
    size: () => r2Storage(settings).size(key),
    read: () => r2Storage(settings).read(key, 10),
    write: () => r2Storage(settings).write(key, Buffer.from('x'), 'image/webp'),
    remove: () => r2Storage(settings).remove(key),
  };

  it.each(Object.entries(operations))('%s reports a refusal by status only', async (_name, run) => {
    fetched.mockResolvedValue(new Response('<Error>detail test-id</Error>', { status: 403 }));
    const error = (await run().catch((e: unknown) => e)) as Error;
    expect(error).toBeInstanceOf(StorageError);
    expect(error.message).toContain('403');
    expect(error.message).not.toMatch(/test-id|test-secret|cloudflarestorage|detail/);
  });

  it.each(Object.entries(operations))('%s hides the details of a network failure', async (_name, run) => {
    fetched.mockRejectedValue(new TypeError(`fetch failed for ${objectUrl}`));
    const error = (await run().catch((e: unknown) => e)) as Error;
    expect(error).toBeInstanceOf(StorageError);
    expect(error.message).not.toContain('cloudflarestorage');
    expect(error.cause).toBeUndefined();
  });

  it('tries a busy server a few times, then gives up', async () => {
    fetched.mockImplementation(() => Promise.resolve(new Response(null, { status: 503 })));
    await expect(r2Storage(settings).remove(key)).rejects.toThrow('503');
    expect(fetched).toHaveBeenCalledTimes(3);
  });

  it('sends nothing for a bad key', async () => {
    const storage = r2Storage(settings);
    await expect(storage.size('../x')).rejects.toThrow(StorageError);
    await expect(storage.read('../x', 10)).rejects.toThrow(StorageError);
    await expect(storage.write('../x', Buffer.from('x'), 'image/webp')).rejects.toThrow(StorageError);
    await expect(storage.remove('../x')).rejects.toThrow(StorageError);
    expect(fetched).not.toHaveBeenCalled();
  });

  it.each([
    { accountId: 'evil.example/' },
    { accountId: 'a@b' },
    { bucket: '../other' },
    { bucket: 'a/b' },
  ])('refuses settings that would change the address: %j', (wrong) => {
    expect(() => r2Storage({ ...settings, ...wrong })).toThrow(StorageError);
  });
});
