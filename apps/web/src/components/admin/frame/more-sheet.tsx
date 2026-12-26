'use client';

import type { AdminRole } from '@argiva/domain';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { useHydrated } from '../use-hydrated';
import styles from './frame.module.css';
import { Icon } from './icons';
import { menuFor } from './modules';
import { MenuGroup, useFrameLocation } from './rail';

/** Where the bottom bar gives way to the side menu. */
const COMPUTER = '(min-width: 48rem)';

/**
 * A button that opens a sheet. Before the page has loaded it is a plain disclosure, so what is inside
 * can still be reached; once it has, the sheet is a modal dialog, which closes with Escape, its close
 * button, a tap outside or a link, and gives the focus back.
 */
export function Sheet({
  title,
  trigger,
  triggerLabel,
  triggerClass,
  current,
  panelClass,
  onOpen,
  children,
}: {
  title: string;
  trigger: ReactNode;
  /** The button's name, where what it shows is not enough. */
  triggerLabel?: string;
  triggerClass: string | undefined;
  current?: boolean;
  /** Places the dialog elsewhere than the usual bottom or middle. */
  panelClass?: string | undefined;
  onOpen?: () => void;
  children: ReactNode;
}) {
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const close = () => dialog.current?.close();
  const marked = current ? '' : undefined;

  // A sheet left open when the screen widens or narrows would be hidden and still block the page.
  useEffect(() => {
    if (!open) return;
    const width = window.matchMedia?.(COMPUTER);
    const shut = () => dialog.current?.close();
    width?.addEventListener('change', shut);
    return () => width?.removeEventListener('change', shut);
  }, [open]);

  if (!hydrated) {
    // One name for every sheet, so that opening one closes the other without a script.
    return (
      <details className={styles.sheetBox} name="admin-sheet">
        <summary className={triggerClass} aria-label={triggerLabel} data-current={marked}>
          {trigger}
        </summary>
        <div className={styles.sheet}>
          <p className={styles.sheetHead}>{title}</p>
          <div className={styles.sheetBody}>{children}</div>
        </div>
      </details>
    );
  }
  return (
    <>
      <button
        ref={button}
        type="button"
        className={triggerClass}
        aria-label={triggerLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        data-current={marked}
        onClick={() => {
          dialog.current?.showModal();
          closeButton.current?.focus();
          setOpen(true);
          onOpen?.();
        }}
      >
        {trigger}
      </button>
      <dialog
        ref={dialog}
        id={id}
        className={panelClass ? `${styles.sheet} ${panelClass}` : styles.sheet}
        aria-labelledby={`${id}-title`}
        onClose={() => {
          setOpen(false);
          button.current?.focus();
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          close();
        }}
        onClick={(event) => {
          // The dialog itself is only what lies outside its contents: the dimmed page.
          if (event.target === dialog.current || (event.target as Element).closest('a')) close();
        }}
      >
        <SheetInside titleId={`${id}-title`} title={title} closeRef={closeButton} onClose={close}>
          {children}
        </SheetInside>
      </dialog>
    </>
  );
}

/** A modal sheet's grab bar, title, close button and body. */
function SheetInside({
  titleId,
  title,
  closeRef,
  onClose,
  locked,
  children,
}: {
  titleId: string;
  locked?: boolean | undefined;
  title: string;
  closeRef: Ref<HTMLButtonElement>;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className={styles.sheetInner}>
      <span className={styles.grab} aria-hidden="true" />
      <div className={styles.sheetHead}>
        <span id={titleId}>{title}</span>
        <button ref={closeRef} type="button" className={styles.close} aria-label="Close" disabled={locked} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className={styles.sheetBody}>{children}</div>
    </div>
  );
}

/**
 * A sheet the page opens by itself: it is shown for as long as it is drawn, and closing it (Escape,
 * the close button, a tap outside) only asks. The focus goes back to where it was.
 */
export function ModalSheet({
  title,
  onClose,
  panelClass,
  returnTo,
  locked,
  children,
}: {
  title: string;
  onClose: () => void;
  /** Work is on its way: the close button is off, and `onClose` is expected to be ignored. */
  locked?: boolean | undefined;
  panelClass?: string | undefined;
  /** Where the focus goes when there was nowhere it came from. */
  returnTo?: () => HTMLElement | null;
  children: ReactNode;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const closing = useRef(false);
  const back = useRef(returnTo);
  useLayoutEffect(() => {
    const element = dialog.current!;
    const before = document.activeElement as HTMLElement | null;
    const otherwise = back.current;
    closing.current = false;
    element.showModal();
    closeButton.current?.focus();
    return () => {
      closing.current = true;
      element.close();
      const target = before && before !== document.body && before.isConnected ? before : otherwise?.();
      target?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className={panelClass ? `${styles.sheet} ${panelClass}` : styles.sheet}
      aria-labelledby={`${id}-title`}
      // Closed by the browser itself, as after Escape pressed twice.
      onClose={() => {
        if (closing.current || dialog.current?.open) return;
        onClose();
        // Only while work is on its way: shown again, or the page would be left with a sheet
        // nobody can see. Any other sheet stays closed, as `onClose` may have opened another one.
        if (!locked) return;
        window.setTimeout(() => {
          const element = dialog.current;
          if (closing.current || !element || element.open || document.querySelector('dialog[open]')) return;
          element.showModal();
          closeButton.current?.focus();
        }, 0);
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <SheetInside titleId={`${id}-title`} title={title} closeRef={closeButton} onClose={onClose} locked={locked}>
        {children}
      </SheetInside>
    </dialog>
  );
}

/** The bottom bar's last slot: everything that does not fit along it. */
export function MoreSheet({ role }: { role: AdminRole }) {
  const { current } = useFrameLocation();
  const { more } = menuFor(role);
  const here = more.flatMap((group) => group.items).find((module) => module.id === current);
  return (
    <Sheet
      title="More"
      triggerClass={styles.slot}
      current={Boolean(here)}
      trigger={
        <>
          <Icon name="more" />
          <span>More</span>
          {here ? (
            <>
              {' '}
              <span className="argiva-visually-hidden">(current page: {here.label})</span>
            </>
          ) : null}
        </>
      }
    >
      {more.map(({ group, items }) => (
        <MenuGroup key={group} group={group} items={items} />
      ))}
    </Sheet>
  );
}
