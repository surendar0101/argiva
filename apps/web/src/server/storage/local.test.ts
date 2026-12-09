// @vitest-environment node
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageError, StorageTooLarge } from './shared';
import { localStorageDriver, signLocalUpload, verifyLocalUpload } from './local';

const uuid = '3f2b8c1a-9d4e-4f6a-8b2c-1d3e5f7a9b0c';
const other = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const pending = `pending/${uuid}`;
const photo = `photos/${other}/${uuid}/400.webp`;
const secret = 'unit-test-value-that-is-long-enough-000000';
const now = Date.UTC(2026, 11, 8, 10, 0, 0);

const parse = (url: string) => new URL(url, 'https://shop.example.test');

describe('local upload links', () => {
  const link = () => parse(signLocalUpload(pending, 'image/jpeg', 1234, secret, now));
  const verify = (url: URL, key = pending, at = now, withSecret = secret) =>
    verifyLocalUpload(key, url.searchParams, withSecret, at);

  it('points at the staff-only photo route and never carries the secret', () => {
    const url = link();
    expect(url.pathname).toBe(`/admin/photo-files/${pending}`);
    expect(url.href).not.toContain(secret);
  });

  it('is accepted for ten minutes and says what may be uploaded', () => {
    expect(verify(link())).toEqual({ contentType: 'image/jpeg', bytes: 1234 });
    expect(verify(link(), pending, now + 599_000)).not.toBeNull();
  });

  it('is refused once expired', () => {
    expect(verify(link(), pending, now + 600_000)).toBeNull();
    expect(verify(link(), pending, now + 3_600_000)).toBeNull();
  });

  it('works for one key only', () => {
    expect(verify(link(), `pending/${other}`)).toBeNull();
    expect(verify(link(), `pending/../${uuid}`)).toBeNull();
  });

  it.each([
    ['type', 'image/png'],
    ['bytes', '1235'],
    ['bytes', '01234'],
    ['expires', '9999999999'],
    ['signature', 'AAAA'],
    ['signature', ''],
  ])('is refused when %s is changed to %j', (name, value) => {
    const url = link();
    url.searchParams.set(name, value);
    expect(verify(url)).toBeNull();
  });

  it.each(['type', 'bytes', 'expires', 'signature'])('is refused without %s', (name) => {
    const url = link();
    url.searchParams.delete(name);
    expect(verify(url)).toBeNull();
  });

  it('is refused under another secret', () => {
    expect(verify(link(), pending, now, `${secret}x`)).toBeNull();
  });

  it('is not made for a bad key or size', () => {
    expect(() => signLocalUpload('../x', 'image/jpeg', 1, secret, now)).toThrow(StorageError);
    for (const bytes of [0, -1, 1.5, Number.NaN]) {
      expect(() => signLocalUpload(pending, 'image/jpeg', bytes, secret, now)).toThrow(StorageError);
    }
  });
});

describe('local folder storage', () => {
  let base: string;
  let root: string;
  let outside: string;

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'argiva-storage-'));
    root = join(base, 'uploads');
    outside = join(base, 'outside');
    await mkdir(outside);
  });
  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  const storage = () => localStorageDriver(root, secret);

  it('writes, measures, reads and removes a file, making the folders it needs', async () => {
    expect(await storage().size(photo)).toBeNull();
    await storage().write(photo, Buffer.from('abc'), 'image/webp');
    expect(await storage().size(photo)).toBe(3);
    expect(await storage().read(photo, 3)).toEqual(Buffer.from('abc'));
    await storage().write(photo, Buffer.from('defg'), 'image/webp');
    expect(await storage().read(photo, 10)).toEqual(Buffer.from('defg'));
    // No temporary file is left beside it.
    expect(await readdir(join(root, 'photos', other, uuid))).toEqual(['400.webp']);
    await storage().remove(photo);
    expect(await storage().size(photo)).toBeNull();
  });

  it('stops reading as soon as a file is longer than allowed', async () => {
    await storage().write(pending, Buffer.alloc(300_000, 1), 'image/jpeg');
    const error = await storage().read(pending, 299_999).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StorageTooLarge);
    expect(error).toBeInstanceOf(StorageError);
    expect((await storage().read(pending, 300_000)).length).toBe(300_000);
  });

  it('removing a missing file is not an error; reading one is, without naming the folder', async () => {
    await expect(storage().remove(pending)).resolves.toBeUndefined();
    const error = await storage().read(pending, 10).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StorageError);
    expect((error as Error).message).not.toContain(base);
  });

  it('gives an upload link and the header to send, valid ten minutes', async () => {
    vi.useFakeTimers({ now });
    try {
      const upload = await storage().createUpload(pending, 'image/png', 5);
      expect(upload.headers).toEqual({ 'content-type': 'image/png' });
      expect(verifyLocalUpload(pending, parse(upload.url).searchParams, secret, now)).toEqual({
        contentType: 'image/png',
        bytes: 5,
      });
      expect(parse(upload.url).searchParams.get('expires')).toBe(String(now / 1000 + 600));
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses bad keys in every operation', async () => {
    const bad = '../outside/x';
    await expect(storage().createUpload(bad, 'image/png', 1)).rejects.toThrow(StorageError);
    await expect(storage().size(bad)).rejects.toThrow(StorageError);
    await expect(storage().read(bad, 10)).rejects.toThrow(StorageError);
    await expect(storage().write(bad, Buffer.from('x'), 'image/png')).rejects.toThrow(StorageError);
    await expect(storage().remove(bad)).rejects.toThrow(StorageError);
    expect(await readdir(outside)).toEqual([]);
  });

  it('does not follow a folder that is a link out of its folder', async () => {
    await mkdir(root);
    await symlink(outside, join(root, 'pending'));
    await writeFile(join(outside, uuid), 'private');

    await expect(storage().size(pending)).rejects.toThrow(StorageError);
    await expect(storage().read(pending, 10)).rejects.toThrow(StorageError);
    await expect(storage().write(pending, Buffer.from('x'), 'image/png')).rejects.toThrow(StorageError);
    await expect(storage().remove(pending)).rejects.toThrow(StorageError);
    expect(await readFile(join(outside, uuid), 'utf8')).toBe('private');
  });

  it('does not follow a deeper folder link', async () => {
    await mkdir(join(root, 'photos'), { recursive: true });
    await symlink(outside, join(root, 'photos', other));
    await expect(storage().write(photo, Buffer.from('x'), 'image/webp')).rejects.toThrow(StorageError);
    expect(await readdir(outside)).toEqual([]);
  });

  it.each(['existing', 'missing'])('does not follow a file that is a link to an %s target', async (kind) => {
    const target = join(outside, 'target');
    if (kind === 'existing') await writeFile(target, 'private');
    await mkdir(join(root, 'pending'), { recursive: true });
    await symlink(target, join(root, 'pending', uuid));

    await expect(storage().size(pending)).rejects.toThrow(StorageError);
    await expect(storage().read(pending, 10)).rejects.toThrow(StorageError);
    await expect(storage().write(pending, Buffer.from('x'), 'image/png')).rejects.toThrow(StorageError);
    await expect(storage().remove(pending)).rejects.toThrow(StorageError);
    expect(await readdir(outside)).toEqual(kind === 'existing' ? ['target'] : []);
    if (kind === 'existing') expect(await readFile(target, 'utf8')).toBe('private');
  });

  it('may itself be reached through a link, as configured', async () => {
    await symlink(outside, root);
    await storage().write(pending, Buffer.from('ok'), 'image/png');
    expect(await readFile(join(outside, 'pending', uuid), 'utf8')).toBe('ok');
  });
});
