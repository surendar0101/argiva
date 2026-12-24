import type { AdminRole } from '@argiva/domain';
import { ROLE_LABELS } from '../roles';
import { SignOutButton } from '../sign-out-button';
import styles from './frame.module.css';
import { ModeControl } from './mode-control';
import { Sheet } from './more-sheet';

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0])
    .join('')
    .toUpperCase();

/** Who is signed in, this device's screen colours, and Sign out. `label` shows under the initials in the side menu. */
export function You({ name, role, label }: { name: string; role: AdminRole; label?: boolean }) {
  return (
    <Sheet
      title="You"
      triggerClass={label ? styles.item : styles.youButton}
      triggerLabel={`You, ${name}`}
      trigger={
        <>
          <span className={styles.avatar} aria-hidden="true">
            {initials(name)}
          </span>
          {label ? <span>You</span> : null}
        </>
      }
    >
      <p className={styles.person}>
        <strong>{name}</strong>
        <span>{ROLE_LABELS[role]}</span>
      </p>
      <ModeControl />
      <SignOutButton />
    </Sheet>
  );
}
