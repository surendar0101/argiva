'use client';

import { mayMovePiece, parseWeights } from '@argiva/domain';
import { useState } from 'react';
import { sizeName } from '../../../lib/product-labels';
import { weightText } from '../../../lib/rupees';
import { weightsProblem } from '../../../lib/weights';
import type { ProductPieceView, ProductView } from '../../../server/admin/product-reads';
import { Field, SelectField, TextAreaField } from '../admin-form';
import styles from '../admin.module.css';
import { ActionButtons, StepForm, type ActionButton, type FormAction } from './step-form';

/** How the typed weights will be read, before anything is saved. */
function previewOf(typed: string): { problem: boolean; text: string } {
  const parsed = parseWeights(typed);
  if (!parsed.ok) return { problem: true, text: weightsProblem(parsed) };
  const count = parsed.centigrams.length;
  if (!count) return { problem: false, text: '' };
  const list = parsed.centigrams.map((weight) => `${weightText(weight)} g`).join(', ');
  return { problem: false, text: `This adds ${count} ${count === 1 ? 'piece' : 'pieces'}: ${list}.` };
}

export function AddPiecesForm({ action, product }: { action: FormAction; product: ProductView }) {
  const [typed, setTyped] = useState('');
  const preview = previewOf(typed);
  const calculator = product.method === 'calculator';
  return (
    <StepForm
      action={async (data) => {
        const answer = await action(data);
        if (answer.status === 'saved') setTyped('');
        return answer;
      }}
      submitLabel="Add pieces"
      clearOnSave
    >
      <input type="hidden" name="productId" value={product.id} />
      <input type="hidden" name="expectedVersion" value={product.version} />
      <SelectField name="sizeId" label="Size of these pieces" hint="Add one size at a time.">
        {product.sizes.length > 1 ? <option value="">Choose…</option> : null}
        {product.sizes.map((size) => (
          <option key={size.id} value={size.id}>
            {sizeName(size.label)}
          </option>
        ))}
      </SelectField>
      <TextAreaField
        name="weights"
        label="Weights in grams"
        hint={`Use a dot for grams, one per line, for example 24.1. Each entry is one piece; a semicolon, or a comma followed by a space, also separates them.${
          calculator ? ' The price is worked out from the weight.' : ''
        }`}
        rows={4}
        onChange={(event) => setTyped(event.target.value)}
        autoComplete="off"
        spellCheck={false}
      />
      <p className={preview.problem ? styles.error : styles.hint} data-testid="weight-preview" aria-live="polite">
        {preview.text}
      </p>
      {calculator ? null : (
        <Field
          name="count"
          label="Or how many pieces"
          hint="If you do not record weights, leave the box above empty and say how many pieces to add."
          inputMode="numeric"
          autoComplete="off"
        />
      )}
    </StepForm>
  );
}

/** What this person may do with a piece as it is now. */
export function PieceMoves({ action, piece, role }: { action: FormAction; piece: Pick<ProductPieceView, 'id' | 'code' | 'state' | 'version'>; role: string }) {
  const { id, code, state, version } = piece;
  const buttons: ActionButton[] = (
    [
      ['sold', `Mark ${code} sold`, state === 'available'],
      ['withdrawn', `Withdraw ${code}`, state === 'available' || state === 'waiting_price'],
      ['available', `Put ${code} back`, state === 'sold' || state === 'withdrawn'],
    ] as const
  )
    .filter(([to, , offered]) => offered && mayMovePiece(role, state, to))
    .map(([to, label]) => ({ label, action, fields: { pieceId: id, expectedVersion: version, to } }));
  return <ActionButtons buttons={buttons} />;
}

export function PieceWeightForm({
  action,
  piece,
  calculator,
  typed,
}: {
  action: FormAction;
  piece: Pick<ProductPieceView, 'id' | 'code' | 'version' | 'weightCentigrams'>;
  calculator: boolean;
  /** Typed and not saved yet, where the screen keeps it: the box starts with it. */
  typed?: string | undefined;
}) {
  return (
    <StepForm action={action} submitLabel={`Save weight of ${piece.code}`}>
      <input type="hidden" name="pieceId" value={piece.id} />
      <input type="hidden" name="expectedVersion" value={piece.version} />
      <Field
        key={piece.version}
        name="weight"
        label={`Weight of ${piece.code} (grams)`}
        hint={
          calculator
            ? 'Use a dot for grams. Changing it removes this piece’s price until a new one is set.'
            : 'Use a dot for grams. Leave empty if you do not record it.'
        }
        defaultValue={typed ?? (piece.weightCentigrams != null ? weightText(piece.weightCentigrams) : '')}
        inputMode="decimal"
        autoComplete="off"
      />
    </StepForm>
  );
}
