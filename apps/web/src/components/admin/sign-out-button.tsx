'use client';

import { Button } from '@argiva/ui';
import { startTransition, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { signOutAction } from '../../app/admin/actions';
import { signOutPlainAction } from '../../app/admin/sign-out-action';
import { clearPriceWork } from '../../lib/clear-price-work';
import { currentPerson, deviceDatabase, listKept, noteLeaving, noteSignedOut } from '../../lib/kept-database';
import { openPageUnsaved } from '../../lib/unsaved-changes';
import styles from './admin.module.css';
import { ModalSheet } from './frame/more-sheet';
import { clearPractice, deviceStorage } from './playground/clear-practice';
import { forgetBaseline } from './playground/cleared-baseline';

/** A move to another page is how a server action says it has finished. */
const moved = (error: unknown) => {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT');
};

/** How long signing out waits for the device to say what it keeps. */
const LOOK_MS = 800;

/**
 * How many changes signing out would delete: those kept on the device and those of the open page.
 * Null when the device has not said in time what it keeps.
 */
async function notSaved(): Promise<number | null> {
  const person = currentPerson();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => (timer = setTimeout(() => done(null), LOOK_MS)));
  const kept = person ? await Promise.race([listKept(deviceDatabase(), person), late]) : [];
  clearTimeout(timer);
  if (!kept) return null;
  // Practice is made up, and goes with its own screens.
  const real = kept.filter((row) => row.space === 'real').map((row) => (row.field ? `${row.productId}/${row.field}` : row.key));
  return new Set([...real, ...openPageUnsaved()]).size;
}

/**
 * A plain form, so signing out works even before the page is ready; the sign-in page it then leads to
 * clears the device. Once ready, it needs a connection, asks first when there are unsaved changes,
 * stops saves once signing out, and removes them only when the sign-out has happened.
 */
export function SignOutButton() {
  const [says, setSays] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  /** Set while asking: how many (null when not known), and where the sheet is drawn (inside the admin's colours). */
  const [asking, setAsking] = useState<{ count: number | null; into: Element } | null>(null);
  const looking = useRef(false);

  async function signOut(event: FormEvent) {
    event.preventDefault();
    const form = event.currentTarget;
    // Nothing is cleared for a sign-out that cannot happen.
    if (navigator.onLine === false) return setSays('Needs a connection');
    setSays(null);
    if (looking.current) return;
    looking.current = true;
    const count = await notSaved();
    looking.current = false;
    if (count !== 0) return setAsking({ count, into: form.closest('[data-admin-mode]') ?? document.body });
    leave();
  }

  function leave() {
    setAsking(null);
    // The connection may have gone while the sheet was open.
    if (navigator.onLine === false) return setSays('Needs a connection');
    clearPractice(deviceStorage());
    // This page did the clearing, so it is not one to be told about.
    forgetBaseline();
    const stayed = noteLeaving();
    setLeaving(true);
    startTransition(async () => {
      try {
        await signOutAction();
      } catch (error) {
        if (!moved(error)) {
          stayed();
          setLeaving(false);
          setSays('Could not sign out. Try again.');
          return;
        }
      }
      noteSignedOut();
      clearPriceWork();
    });
  }

  return (
    <form action={signOutPlainAction} onSubmit={(event) => void signOut(event)}>
      <Button type="submit" variant="outline" disabled={leaving}>
        {leaving ? 'Signing out…' : 'Sign out'}
      </Button>
      {says ? (
        <p className={styles.error} role="alert">
          {says}
        </p>
      ) : null}
      {asking
        ? createPortal(
            // Kept from the sheet this button may be in, which would close on the same key.
            <div onKeyDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
              <ModalSheet
                title={
                  asking.count === null ? 'Changes may not be saved' : `${asking.count} ${asking.count === 1 ? 'change is' : 'changes are'} not saved`
                }
                onClose={() => setAsking(null)}
              >
                <p>
                  Signing out removes {asking.count === null ? 'anything not saved' : asking.count === 1 ? 'it' : 'them'} from this device.
                </p>
                <div className={styles.actions}>
                  <Button type="button" onClick={() => setAsking(null)}>
                    Stay
                  </Button>
                  <Button type="button" variant="outline" onClick={leave}>
                    Sign out anyway
                  </Button>
                </div>
              </ModalSheet>
            </div>,
            asking.into,
          )
        : null}
    </form>
  );
}
