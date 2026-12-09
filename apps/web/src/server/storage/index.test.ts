// @vitest-environment node
import { loadConfig } from '@argiva/config';
import { describe, expect, it } from 'vitest';
import { photoStorage } from './index';
import { isStorageKey } from './shared';

const uuid = '3f2b8c1a-9d4e-4f6a-8b2c-1d3e5f7a9b0c';
const product = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

const config = (extra: Record<string, string>) =>
  loadConfig({
    APP_ENV: 'local',
    APP_BASE_URL: 'https://shop.example.test',
    DATABASE_URL: 'postgres://u:p@localhost:5432/db',
    STORAGE_DRIVER: 'local',
    STORAGE_LOCAL_DIR: './.data/uploads',
    AUTH_SECRET: 'unit-test-value-that-is-long-enough-000000',
    ...extra,
  });
const r2 = {
  STORAGE_DRIVER: 'r2',
  R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  R2_BUCKET: 'test-bucket',
  R2_ACCESS_KEY_ID: 'test-id',
  R2_SECRET_ACCESS_KEY: 'test-secret',
};

describe('storage keys', () => {
  it.each([`pending/${uuid}`, `photos/${product}/${uuid}/400.webp`, `photos/${product}/${uuid}/2000.webp`])(
    'accepts %s',
    (key) => expect(isStorageKey(key)).toBe(true),
  );

  it.each([
    '',
    'pending',
    'pending/',
    `/pending/${uuid}`,
    `pending/${uuid}/`,
    `pending//${uuid}`,
    `pending/../${uuid}`,
    `../pending/${uuid}`,
    `pending/${uuid}\n`,
    `pending/${uuid}\0`,
    `pending/${uuid}?x=1`,
    `pending/${uuid.toUpperCase()}`,
    'pending/not-a-uuid',
    `pending\\${uuid}`,
    `other/${uuid}`,
    `photos/${product}/${uuid}/0.webp`,
    `photos/${product}/${uuid}/0400.webp`,
    `photos/${product}/${uuid}/400.jpg`,
    `photos/${product}/${uuid}/400xwebp`,
    `photos/${product}/${uuid}/../400.webp`,
    `photos/../${uuid}/400.webp`,
    `photos/${product}/%2e%2e/400.webp`,
  ])('refuses %j', (key) => expect(isStorageKey(key)).toBe(false));
});

describe('photoStorage', () => {
  it('is available with the local driver on a developer computer', () => {
    expect(photoStorage(config({}))).not.toBeNull();
  });

  it.each(['staging', 'production'])('is off with the local driver in %s', (appEnv) => {
    expect(photoStorage(config({ APP_ENV: appEnv }))).toBeNull();
  });

  it.each(['local', 'staging', 'production'])('uses R2 when configured, in %s', async (appEnv) => {
    const storage = photoStorage(config({ APP_ENV: appEnv, ...r2 }));
    const { url } = await storage!.createUpload(`pending/${uuid}`, 'image/jpeg', 10);
    expect(new URL(url).host).toBe('0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com');
  });

  it('reads the application configuration by default', () => {
    expect(photoStorage()).not.toBeNull();
  });
});
