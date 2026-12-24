'use client';

import { mayMovePiece } from '@argiva/domain';
import { weightText } from '../../../lib/rupees';
import type { ProductPieceView } from '../../../server/admin/product-reads';
import { Field } from '../admin-form';
import { ActionButtons, StepForm, type ActionButton, type FormAction } from './step-form';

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
