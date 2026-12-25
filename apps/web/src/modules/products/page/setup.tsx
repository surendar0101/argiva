/**
 * "Are the pieces different?" and how the price is set. They change what else a product holds, so
 * they ask first and are saved whole, after every field is on the server and with no save beside it.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { ProductChoices } from '../../../components/admin/products/choices';
import type { ProductDesk, SetupAnswer, SetupChange } from '../desk';
import { useSavePage, useSaves } from '../saves/use-field';
import type { PageProduct } from './page-product';
import styles from './page.module.css';
import { silverWords } from './words';

export function lockedReason(product: PageProduct): string | null {
  if (!product.locked) return null;
  return product.state === 'published' ? 'Locked while the product is live.' : 'Locked once there is a piece, stock or a price.';
}

interface Question {
  title: string;
  words: ReactNode;
  change: Pick<SetupChange, 'tracking' | 'method'>;
}

function useSetupSave(desk: ProductDesk, product: PageProduct) {
  const engine = useSaves();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [reason, setReason] = useState<Extract<SetupAnswer, { status: 'error' }>['reason']>();
  const clear = () => {
    setProblem('');
    setReason(undefined);
  };
  /** False when the server did not take it, so the sheet stays with what was chosen. */
  async function save(change: Omit<SetupChange, 'id' | 'expectedVersion'>): Promise<boolean> {
    clear();
    setBusy(true);
    try {
      await engine.idle();
      if (engine.page().unsaved) {
        // The changes are on the page, under the sheet.
        setProblem('Some changes are not saved yet. Save them first.');
        return true;
      }
      const release = engine.hold();
      try {
        const answer = await desk.saveSetup({ id: product.id, expectedVersion: engine.page().actionVersion, ...change });
        if (answer.status === 'saved') engine.seen(answer.version);
        else {
          setProblem(answer.message);
          setReason(answer.reason);
          return false;
        }
        return true;
      } finally {
        release();
      }
    } catch {
      setProblem('The shop could not be reached. Try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, problem, reason, save, clear };
}

function Ask({
  question,
  choices,
  busy,
  trouble,
  onChange,
  onClose,
}: {
  question: Question;
  choices: ProductChoices | null;
  busy: boolean;
  /** Why the last try did not change it. */
  trouble: ReactNode;
  onChange: (change: Omit<SetupChange, 'id' | 'expectedVersion'>) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [silver, setSilver] = useState('');
  const needsSilver = question.change.method === 'calculator';
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className={styles.ask} aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>{question.title}</h2>
      {question.words}
      {needsSilver ? (
        <div className={styles.field}>
          <label htmlFor={`${id}-silver`}>Silver type</label>
          <select id={`${id}-silver`} className={styles.input} value={silver} onChange={(event) => setSilver(event.target.value)}>
            <option value="" disabled>
              Choose silver
            </option>
            {(choices?.silver ?? [])
              .filter((one) => one.active)
              .map((one) => (
                <option key={one.id} value={one.id}>
                  {`${one.name}: ${silverWords(one.purity, one.finish)}`}
                </option>
              ))}
          </select>
        </div>
      ) : null}
      {busy ? <p className={styles.hint}>Changing…</p> : null}
      {trouble}
      <div className={styles.row}>
        <button type="button" className={styles.button} onClick={onClose}>
          Keep it as it is
        </button>
        <button
          type="button"
          className={styles.primary}
          aria-disabled={busy || (needsSilver && !silver) || undefined}
          onClick={() => {
            if (busy || (needsSilver && !silver)) return;
            onChange({ ...question.change, ...(needsSilver ? { silverCategoryId: silver } : {}) });
          }}
        >
          Change
        </button>
      </div>
    </dialog>
  );
}

function Choice({
  desk,
  product,
  choices,
  label,
  help,
  options,
  current,
  reason,
}: {
  desk: ProductDesk;
  product: PageProduct;
  choices: ProductChoices | null;
  label: string;
  help: ReactNode;
  options: { words: string; value: string; question: Question }[];
  current: string;
  /** Why it cannot change; null when it can. */
  reason: string | null;
}) {
  const id = useId();
  const page = useSavePage();
  const { busy, problem, reason: refusal, save, clear } = useSetupSave(desk, product);
  const [question, setQuestion] = useState<Question | null>(null);
  const why = reason ?? (page.offline ? 'Needs a connection.' : null);
  const trouble = problem ? (
    <p className={styles.problem} role="alert">
      {problem}
      {refusal === 'signed_out' ? (
        <>
          {' '}
          <a href="/admin/sign-in" target="_blank" rel="noopener">
            Sign in again
          </a>
        </>
      ) : null}
    </p>
  ) : null;
  return (
    <div className={styles.field} role="group" aria-labelledby={`${id}-label`}>
      <div className={styles.labelRow}>
        <span id={`${id}-label`} className={styles.label}>
          {label}
        </span>
        {help}
      </div>
      <div className={styles.choices}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={styles.choice}
            aria-pressed={option.value === current}
            aria-disabled={why || busy || !page.ready ? true : undefined}
            aria-describedby={why ? `${id}-why` : undefined}
            onClick={() => {
              if (why || busy || !page.ready || option.value === current) return;
              clear();
              setQuestion(option.question);
            }}
          >
            {option.words}
          </button>
        ))}
      </div>
      {why ? (
        <p id={`${id}-why`} className={styles.hint}>
          {why}
        </p>
      ) : null}
      {question ? null : busy ? <p className={styles.hint}>Changing…</p> : null}
      {question ? null : trouble}
      {question ? (
        <Ask
          question={question}
          choices={choices}
          busy={busy}
          trouble={trouble}
          onChange={(change) => void save(change).then((done) => (done ? setQuestion(null) : undefined))}
          onClose={() => setQuestion(null)}
        />
      ) : null}
    </div>
  );
}

interface SetupProps {
  desk: ProductDesk;
  product: PageProduct;
  choices: ProductChoices | null;
  help: ReactNode;
}

export function PiecesChoice(props: SetupProps) {
  const question = (tracking: 'count' | 'piece'): Question => ({
    title: 'Change how this is counted?',
    words: (
      <p>
        {tracking === 'piece'
          ? 'Each piece will have its own weight, code and price.'
          : 'Each size will have one price and a number in stock.'}{' '}
        This locks once there is a piece, stock or a price.
      </p>
    ),
    change: { tracking },
  });
  return (
    <Choice
      {...props}
      label="Are the pieces different?"
      current={props.product.tracking}
      reason={lockedReason(props.product)}
      options={[
        { words: 'All the same: one price per size', value: 'count', question: question('count') },
        { words: 'Each one is different: its own weight and code', value: 'piece', question: question('piece') },
      ]}
    />
  );
}

export function PriceChoice(props: SetupProps) {
  const { product } = props;
  const fixed = product.chargesFixed
    ? 'Only the Owner or a Manager can change this, because the product has its own charges.'
    : null;
  return (
    <Choice
      {...props}
      label="Price"
      current={product.method}
      reason={lockedReason(product) ?? fixed}
      options={[
        {
          words: 'I type the price',
          value: 'piece_rate',
          question: {
            title: 'Type the price yourself?',
            words: (
              <p>
                Silver stays {silverWords(product.composition.purity, product.composition.finish)}.
                {product.ownCharges.any ? ' The product’s own charges are removed.' : ''}
              </p>
            ),
            change: { method: 'piece_rate' },
          },
        },
        {
          words: 'Work it out from the weight',
          value: 'calculator',
          question: {
            title: 'Work the price out from the weight?',
            words: <p>Choose the silver type. It gives the rate and the charges.</p>,
            change: { method: 'calculator' },
          },
        },
      ]}
    />
  );
}
