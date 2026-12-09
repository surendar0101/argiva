import { getConfig, requireAuthConfig, type AppConfig } from '@argiva/config';
import { localStorageDriver } from './local';
import { r2Storage } from './r2';
import type { PhotoStorage } from './shared';

export { signLocalUpload, verifyLocalUpload } from './local';
export { isStorageKey, StorageError, StorageTooLarge, UPLOAD_LINK_SECONDS, type PhotoStorage } from './shared';

/**
 * Where photos live, or `null` when uploading is off: the local folder is for a developer's
 * computer only, because files are never kept on the web server online.
 */
export function photoStorage(config: AppConfig = getConfig()): PhotoStorage | null {
  const { storage } = config;
  if (storage.driver === 'r2') return r2Storage(storage);
  if (config.appEnv !== 'local') return null;
  return localStorageDriver(storage.localDir, requireAuthConfig(config).secret);
}
