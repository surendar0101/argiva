/** The "…" menu: unpublish, copy and archive, as far as this role may; and the sheet before a copy. */
import { can } from '@argiva/domain';
import { useState } from 'react';
import { newToken } from '../../../lib/new-token';
import { ModalSheet } from '../../../components/admin/frame/more-sheet';
import styles from './page.module.css';
import own from './ready-bar.module.css';
import type { PageProduct } from './page-product';

export type MenuChoice = 'unpublish' | 'copy' | 'archive';

export function ProductMenu({
  product,
  role,
  disabled,
  choose,
}: {
  product: Pick<PageProduct, 'state'>;
  role: string;
  disabled: boolean;
  choose: (choice: MenuChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const manage = can(role, 'products.manage');
  const choices: [MenuChoice, string][] = [];
  if (manage && product.state === 'published') choices.push(['unpublish', 'Unpublish']);
  if (can(role, 'products.edit')) choices.push(['copy', 'Copy product']);
  if (manage && product.state !== 'archived') choices.push(['archive', 'Archive']);
  if (!choices.length) return null;
  return (
    <>
      <button
        type="button"
        className={`${styles.button} ${own.more}`}
        aria-label="More actions"
        aria-haspopup="dialog"
        aria-disabled={disabled || undefined}
        onClick={() => {
          if (!disabled) setOpen(true);
        }}
      >
        …
      </button>
      {open ? (
        <ModalSheet title="More actions" onClose={() => setOpen(false)}>
          <div className={own.menu}>
            {choices.map(([choice, words]) => (
              <button
                key={choice}
                type="button"
                className={styles.button}
                onClick={() => {
                  setOpen(false);
                  choose(choice);
                }}
              >
                {words}
              </button>
            ))}
          </div>
        </ModalSheet>
      ) : null}
    </>
  );
}

/** Mounted when asked for: its token is made then, so that two taps make one copy. */
export function CopySheet({
  name,
  busy,
  said,
  make,
  onClose,
}: {
  name: string;
  busy: boolean;
  said: string | null;
  make: (token: string) => void;
  onClose: () => void;
}) {
  const [token] = useState(newToken);
  return (
    <ModalSheet title={`Copy ${name}?`} onClose={onClose}>
      <p className={styles.lead}>The copy is a new draft.</p>
      <p>Copied: details, silver, sizes and weights, charge changes.</p>
      <p>Not copied: photos, prices, how many, pieces.</p>
      {said ? (
        <p role="alert" className={styles.problem}>
          {said}
        </p>
      ) : null}
      <div className={styles.sheetActions}>
        <button type="button" className={styles.primary} disabled={busy} onClick={() => make(token)}>
          {busy ? 'Copying…' : 'Make a copy'}
        </button>
      </div>
    </ModalSheet>
  );
}
