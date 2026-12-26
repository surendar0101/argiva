import { useSyncExternalStore } from 'react';

const connection = (changed: () => void) => {
  window.addEventListener('online', changed);
  window.addEventListener('offline', changed);
  return () => {
    window.removeEventListener('online', changed);
    window.removeEventListener('offline', changed);
  };
};

/** Whether the browser says it has no connection. */
export const useOffline = () => !useSyncExternalStore(connection, () => navigator.onLine, () => true);
