/**
 * The main button (look spec 4.11). Where it cannot act it is dashed and says why beside itself.
 * Not `disabled`: that would drop the focus, and hide the button from the keyboard.
 */
import { useId, type ReactNode } from 'react';
import styles from './page.module.css';

export function MainButton({
  why = null,
  busy = false,
  blocked = false,
  whyClass = styles.hint,
  onPress,
  children,
}: {
  /** Why it cannot act, said beside it. */
  why?: string | null;
  /** What it does is on its way. */
  busy?: boolean;
  /** Nothing to do, or a reason said elsewhere. */
  blocked?: boolean;
  whyClass?: string | undefined;
  onPress: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const off = why !== null || blocked || busy;
  return (
    <>
      <button
        type="button"
        className={styles.primary}
        aria-disabled={off || undefined}
        aria-describedby={why === null ? undefined : id}
        onClick={() => {
          if (!off) onPress();
        }}
      >
        {children}
      </button>
      {why === null ? null : (
        <span id={id} className={whyClass}>
          {why}
        </span>
      )}
    </>
  );
}
