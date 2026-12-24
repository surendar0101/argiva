'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import styles from './toast.module.css';

/** How long a message stays up. */
const SHOW_MS = 2500;

interface ToastValue {
  say: (message: string) => void;
}

const ToastContext = createContext<ToastValue | undefined>(undefined);

/** Short messages ("Added to your bag"). The status region is always on the page, so readers hear changes. */
export function ToastProvider({
  children,
  onSay,
}: {
  children: ReactNode;
  /** True when the message was shown somewhere else, as a preview's frame hands it to its band. */
  onSay?: (message: string) => boolean;
}) {
  const [message, setMessage] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const say = useCallback((next: string) => {
    if (onSay?.(next)) return;
    clearTimeout(timer.current);
    setMessage(next);
    timer.current = setTimeout(() => setMessage(''), SHOW_MS);
  }, [onSay]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const value = useMemo(() => ({ say }), [say]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className={styles.toast} role="status" data-on={message ? 'true' : undefined}>
        {message}
      </div>
    </ToastContext.Provider>
  );
}

const SILENT: ToastValue = { say: () => undefined };

/** Outside a provider (a preview, a test) saying something does nothing. */
export function useToast(): ToastValue {
  return useContext(ToastContext) ?? SILENT;
}
