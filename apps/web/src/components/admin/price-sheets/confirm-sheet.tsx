'use client';

/**
 * The one deliberate tap before prices are published or sent. The one-time token is made when the
 * sheet opens, so a retry from the same sheet cannot do the work twice.
 */
import { useRef, useState, type ReactNode } from 'react';
import { ModalSheet } from '../frame/more-sheet';
import styles from './price-sheets.module.css';

export function ConfirmSheet({
  title,
  lines,
  action,
  busyLabel = 'Publishing…',
  reason,
  onConfirm,
  onClose,
}: {
  title: string;
  /** One paragraph each. */
  lines: ReactNode[];
  action: string;
  /** What the button reads while sending; may change meanwhile ("Publishing 200 of 238…"). */
  busyLabel?: string | undefined;
  /** Why it cannot be done now, for example "Needs a connection." */
  reason?: string | null | undefined;
  /** Returns what went wrong, if anything did; the sheet then stays for another try. */
  onConfirm: (token: string) => Promise<string | void> | string | void;
  onClose: () => void;
}) {
  const [token] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set before the next drawing, so two taps in one go send once.
  const sending = useRef(false);

  async function confirm() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    let problem: string | void;
    try {
      problem = await onConfirm(token);
    } catch {
      problem = 'Could not send. Try again.';
    }
    // Success keeps the button off: the caller closes the sheet.
    if (!problem) return;
    sending.current = false;
    setBusy(false);
    setError(problem);
  }
  const close = () => {
    if (!sending.current) onClose();
  };

  return (
    <ModalSheet title={title} onClose={close} locked={busy}>
      {lines.map((line, at) => (
        <p key={at}>{line}</p>
      ))}
      {reason ? <p className={styles.quiet}>{reason}</p> : null}
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
      <p role="status" className="argiva-visually-hidden">
        {busy ? busyLabel : ''}
      </p>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={busy || Boolean(reason)} onClick={() => void confirm()}>
          {busy ? busyLabel : action}
        </button>
        <button type="button" className={styles.button} disabled={busy} onClick={close}>
          Go back
        </button>
      </div>
    </ModalSheet>
  );
}
