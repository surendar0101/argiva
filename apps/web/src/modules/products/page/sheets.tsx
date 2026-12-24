/**
 * The sheets the product page opens by itself: two values of one field (spec 2.7), a sign-in that
 * ended (2.3), and a product that was published or archived meanwhile. One at a time.
 */
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { ModalSheet } from '../../../components/admin/frame/more-sheet';
import type { ProductChoices } from '../../../components/admin/products/choices';
import { clock } from '../list/words';
import type { Conflict, FieldName, PageSnapshot } from '../saves/engine';
import { movedLine } from '../saves/save-status';
import { useField, useSaves } from '../saves/use-field';
import { diffWords, type Part } from './diff-words';
import styles from './page.module.css';
import { ago, fieldId, LABELS, valueWords } from './words';

const FIELDS = Object.keys(LABELS) as FieldName[];

/** Text put on the clipboard, and what to say of it. The text stays on screen either way. */
function useCopy() {
  const [says, setSays] = useState('');
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setSays('Copied.');
    } catch {
      setSays('Could not copy. Select the text above and copy it yourself.');
    }
  }
  const note = (
    <p role="status" className={styles.copied}>
      {says}
    </p>
  );
  return { copy, note };
}

function Side({ title, parts }: { title: string; parts: Part[] }) {
  return (
    <div className={styles.side}>
      <h3>{title}</h3>
      <p>
        {parts.map((part, at) =>
          part.differs ? (
            // Underlined for the eye, and said for a screen reader.
            <u key={at}>
              <span className="argiva-visually-hidden">(differs: </span>
              <span data-words>{part.text}</span>
              <span className="argiva-visually-hidden">)</span>
            </u>
          ) : (
            <span key={at}>{part.text}</span>
          ),
        )}
      </p>
    </div>
  );
}

/** How the two sides and the choices are called: for a colleague, for the person’s own change, and for text kept here. */
function wording({ mine, kept, by, at }: Conflict) {
  const when = at ? `, ${clock(new Date(at))}` : '';
  if (kept) {
    return {
      title: 'You typed this in two ways',
      here: 'Typed now',
      there: 'Typed earlier, not saved',
      keep: 'Keep what is typed now',
      use: 'Use the earlier one',
      copy: 'Copy what is typed now',
      copyThere: 'Copy the earlier one',
    };
  }
  if (mine) {
    return {
      title: `You changed this on another device${at ? ` ${ago(at)}` : ''}`,
      here: 'Here',
      there: `Saved from your other device${when}`,
      keep: 'Keep this one',
      use: 'Use the saved one',
      copy: 'Copy this one',
    };
  }
  return {
    title: by ? `${by} changed this${at ? ` ${ago(at)}` : ''}` : 'This was changed somewhere else',
    here: 'Yours',
    there: by ? `Theirs (${by}${when})` : 'Theirs',
    keep: 'Keep mine',
    use: 'Use theirs',
    copy: 'Copy mine',
  };
}

function ConflictSheet({ name, choices, onClose }: { name: FieldName; choices: ProductChoices | null; onClose: () => void }) {
  const field = useField(name);
  const { copy, note } = useCopy();
  if (!field.conflict) return null;
  const words = wording(field.conflict);
  const mine = valueWords(name, field.value, choices);
  const theirs = valueWords(name, field.conflict.theirs, choices);
  const [here, there] = diffWords(mine, theirs);
  return (
    <ModalSheet title={words.title} onClose={onClose} returnTo={() => document.getElementById(fieldId(name))}>
      <p className={styles.sheetField}>{LABELS[name]}</p>
      <div className={styles.sides}>
        <Side title={words.here} parts={here} />
        <Side title={words.there} parts={there} />
      </div>
      <div className={styles.sheetActions}>
        <button type="button" className={styles.primary} onClick={field.keepMine}>
          {words.keep}
        </button>
        <button type="button" className={styles.button} onClick={field.useTheirs}>
          {words.use}
        </button>
        <button type="button" className={styles.button} onClick={() => void copy(mine)}>
          {words.copy}
        </button>
        {words.copyThere ? (
          <button type="button" className={styles.button} onClick={() => void copy(theirs)}>
            {words.copyThere}
          </button>
        ) : null}
      </div>
      {note}
    </ModalSheet>
  );
}

/** The clashes the person has closed: each is opened by itself only once. */
export function useClosedClashes() {
  const engine = useSaves();
  const [closed, setClosed] = useState<ReadonlySet<Conflict>>(() => new Set());
  const read = () =>
    FIELDS.find((name) => {
      const field = engine.field(name);
      return field.state === 'conflict' && field.conflict && !closed.has(field.conflict);
    }) ?? null;
  const open = useSyncExternalStore(engine.subscribe, read, () => null);
  return {
    open,
    close: (name: FieldName) => {
      const { conflict } = engine.field(name);
      if (conflict) setClosed((before) => new Set(before).add(conflict));
    },
    reopen: (name: FieldName) => {
      const { conflict } = engine.field(name);
      setClosed((before) => new Set([...before].filter((one) => one !== conflict)));
    },
  };
}

function SignedOutSheet({ page, onClose }: { page: PageSnapshot; onClose: () => void }) {
  const kept = page.unsaved ? ` Your ${page.unsaved} ${page.unsaved === 1 ? 'change is' : 'changes are'} kept.` : '';
  return (
    <ModalSheet title="Your sign-in ended" onClose={onClose}>
      <p className={styles.lead}>
        Your sign-in ended.{kept}
        {page.keptOnDevice ? '' : ' Keep this page open.'}
      </p>
      <p>Sign in in the new tab, then come back here. What is kept is then saved by itself.</p>
      <div className={styles.sheetActions}>
        <a className={styles.primary} href="/admin/sign-in" target="_blank" rel="noopener">
          Sign in again
        </a>
      </div>
    </ModalSheet>
  );
}

/** Every change the server does not have, as text that can be copied. */
function keptText(engine: ReturnType<typeof useSaves>, choices: ProductChoices | null): string {
  return FIELDS.flatMap((name) => {
    const { state, value, conflict } = engine.field(name);
    if (state !== 'failed' && state !== 'conflict') return [];
    const now = `${LABELS[name]}: ${valueWords(name, value, choices)}`;
    return conflict?.kept ? [now, `${LABELS[name]}, typed earlier: ${valueWords(name, conflict.theirs, choices)}`] : [now];
  }).join('\n');
}

function MovedSheet({ page, choices, onClose }: { page: PageSnapshot; choices: ProductChoices | null; onClose: () => void }) {
  const engine = useSaves();
  const { copy, note } = useCopy();
  const text = keptText(engine, choices);
  return (
    <ModalSheet title={`This product ${page.moved!.state === 'draft' ? 'was unpublished' : `was ${page.moved!.state}`}`} onClose={onClose}>
      <p className={styles.lead}>{movedLine(page.moved!, page.unsaved)}</p>
      {text ? <pre className={styles.kept}>{text}</pre> : null}
      <div className={styles.sheetActions}>
        {text ? (
          <button type="button" className={styles.primary} onClick={() => void copy(text)}>
            Copy
          </button>
        ) : null}
        <button type="button" className={styles.button} onClick={onClose}>
          Close
        </button>
      </div>
      {note}
    </ModalSheet>
  );
}

/** Which sheet is up, worst news first. `moved` can be asked for again with `showMoved`. */
export function PageSheets({
  page,
  choices,
  clashes,
  moved,
}: {
  page: PageSnapshot;
  choices: ProductChoices | null;
  clashes: ReturnType<typeof useClosedClashes>;
  moved: { open: boolean; close: () => void };
}): ReactNode {
  const [signInClosed, setSignInClosed] = useState(false);
  // A sign-in that ends again is news again.
  if (signInClosed && !page.signedOut) setSignInClosed(false);
  if (page.moved) return moved.open ? <MovedSheet page={page} choices={choices} onClose={moved.close} /> : null;
  if (page.signedOut) return signInClosed ? null : <SignedOutSheet page={page} onClose={() => setSignInClosed(true)} />;
  const name = clashes.open;
  return name ? <ConflictSheet key={name} name={name} choices={choices} onClose={() => clashes.close(name)} /> : null;
}
