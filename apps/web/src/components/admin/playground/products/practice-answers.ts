/**
 * What the real screens' forms call in practice, instead of server actions: each reads the boxes with
 * the real readers, runs the practice action and answers as the real one does. Nothing is sent.
 */
import { can, type PieceState } from '@argiva/domain';
import { decidedTogetherAnswer, savedAnswer, unreadAnswer } from '../../../../lib/pricing-answer';
import { readCategoryForm, readSettingsForm, readWhatsappForm, type Read } from '../../../../lib/pricing-form';
import {
  readLimitForm,
  readOfferForm,
  readOverridesForm,
  readPieceWeightForm,
  readPiecesForm,
  readPriceForm,
  readSizeListForm,
  readTagForm,
} from '../../../../lib/product-form';
import { PIECE_STATE_LABELS } from '../../../../lib/product-labels';
import { MESSAGES } from '../../../../lib/refusal-messages';
import { decideBatch, type BatchInput, type BatchStep } from './batch-actions';
import { saveList, saveProduct } from './catalog-actions';
import { once } from './practice-host';
import type { BatchDecisionState, BatchStepState, DecisionState, PricingFormState } from '../../form-state';
import { removePhoto, reorderPhotos, setPhotoAlt } from './photo-actions';
import { saveOffer } from './offer-actions';
import { decideRequest, decideRequests, savePrice, saveSettings, saveSilver } from './price-actions';
import { saveWhatsapp } from './whatsapp-action';
import { addPieces, movePiece, setLowStockLimit, updatePiece } from './stock-actions';
import type { Outcome, PracticeProducts, TryAs } from './types';
import type { Apply } from './use-practice';

type Done = Extract<Outcome, { ok: true }>;

const SAVED_PRICES_STAY = 'Saved. Saved prices do not change by themselves.';

const text = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};

const refused = (message: string): PricingFormState => ({ status: 'error', message });

/** What the form says once a price or an offer was saved, sent for approval or taken back. */
function answerFor(outcome: Done, id: string): PricingFormState {
  if (outcome.status === 'applied') return savedAnswer({ ok: true, status: 'applied', id, version: 0 });
  const answer = savedAnswer({ ok: true, status: outcome.status!, requestId: '' });
  return outcome.status === 'requested' && answer.status === 'saved'
    ? { ...answer, message: `${answer.message} To approve it here, choose Owner under “Try as”.` }
    : answer;
}

/** The forms expect an answer that arrives later, as a server's does. */
const later =
  <In, Out>(work: (input: In) => Out) =>
  (input: In): Promise<Out> =>
    Promise.resolve(work(input));

export interface PracticeWork {
  tryAs: TryAs;
  apply: Apply;
  /** A silver category was added. */
  added: (message: string) => void;
}

export function practiceAnswers({ tryAs, apply, added }: PracticeWork) {
  /** Runs one action and says how it went. */
  const run = (action: (state: PracticeProducts) => Outcome, message: string | ((done: Done) => string)): PricingFormState => {
    const outcome = apply(action);
    if (!outcome.ok) return refused(outcome.message);
    return { status: 'saved', message: typeof message === 'string' ? message : message(outcome) };
  };
  /** The same, after reading the boxes. */
  const read = <T,>(result: Read<T>, then: (input: T) => PricingFormState): PricingFormState =>
    result.ok ? then(result.input) : unreadAnswer(result);

  /** Changes to practice photos, which stay on this device. Choosing one is in practice-photos.ts. */
  const photos = {
    reorder: later((data: FormData) =>
      run(
        (state) =>
          reorderPhotos(state, tryAs, {
            productId: text(data, 'productId'),
            pieceId: text(data, 'pieceId') || null,
            photoIds: text(data, 'photoIds').split(','),
          }),
        'Order saved.',
      ),
    ),

    remove: later((data: FormData) => run((state) => removePhoto(state, tryAs, { photoId: text(data, 'photoId') }), 'Photo removed.')),

    saveAlt: later((data: FormData) =>
      run((state) => setPhotoAlt(state, tryAs, { photoId: text(data, 'photoId'), alt: text(data, 'alt') }), 'Description saved.'),
    ),
  };

  return {
    photos,
    saveCharges: later((data: FormData) => {
      if (!can(tryAs, 'products.price')) return refused(MESSAGES.forbidden);
      return read(readOverridesForm(data), (lineOverrides) =>
        run((state) => {
          const product = state.products.find((one) => one.id === text(data, 'productId'));
          return product
            ? saveProduct(state, tryAs, { ...product, lineOverrides })
            : { ok: false, message: MESSAGES.not_found };
        }, 'Charges saved. Saved prices do not change by themselves.'),
      );
    }),

    addPieces: later((data: FormData) => 
      read(readPiecesForm(data), (input) =>
        run(
          (state) => addPieces(state, tryAs, input),
          ({ codes = [] }) => `Added ${codes.length} ${codes.length === 1 ? 'piece' : 'pieces'}: ${codes.join(', ')}.`,
        ),
      )),

    movePiece: later((data: FormData) => {
      const pieceId = text(data, 'pieceId');
      return run(
        (state) => movePiece(state, tryAs, { pieceId, to: text(data, 'to') as PieceState }),
        ({ state }) => {
          const piece = state.products.flatMap((one) => one.pieces).find((one) => one.id === pieceId)!;
          return `Saved. The piece is now: ${PIECE_STATE_LABELS[piece.state].toLowerCase()}.`;
        },
      );
    }),

    saveWeight: later((data: FormData) => 
      read(readPieceWeightForm(data), (input) => run((state) => updatePiece(state, tryAs, input), 'Piece saved.'))),

    savePieceCharges: later((data: FormData) => 
      read(readOverridesForm(data), (lineOverrides) =>
        run((state) => updatePiece(state, tryAs, { pieceId: text(data, 'pieceId'), lineOverrides }), 'Charges saved for this piece.'),
      )),

    savePrice: later((data: FormData) => 
      read(readPriceForm(data), (input): PricingFormState => {
        const outcome = apply((state) => savePrice(state, tryAs, input));
        return outcome.ok ? answerFor(outcome, input.target.id) : refused(outcome.message);
      })),

    saveOffer: later((data: FormData) =>
      read(readOfferForm(data), (input): PricingFormState => {
        const outcome = apply((state) => saveOffer(state, tryAs, input));
        return outcome.ok ? answerFor(outcome, input.target.id) : refused(outcome.message);
      })),

    /** One step of approving or sending back a Manager's batch. A token acts once, as on the server. */
    decideBatch: later((data: FormData): BatchStepState => {
      const token = text(data, 'token');
      const input: BatchInput = {
        batchId: text(data, 'batchId'),
        ids: data.getAll('id').filter((id): id is string => typeof id === 'string'),
        decision: text(data, 'decision') as BatchInput['decision'],
      };
      const other = (): BatchStepState => ({ status: 'error', message: MESSAGES.invalid_details });
      if (!token) return other();
      return once<BatchStepState>(
        { apply },
        token,
        `batch.${input.decision}.${input.batchId}.${[...input.ids].sort().join()}`,
        () => {
          let step: BatchStep | undefined;
          const outcome = apply((state) => {
            const done = decideBatch(state, tryAs, input);
            step = done.step;
            return done;
          });
          return outcome.ok ? { status: 'done', ...step! } : { status: 'error', message: outcome.message };
        },
        (answer) => answer.status === 'done',
        other,
      );
    }),

    /** Several requests, prices and offers, decided at once by the Owner. */
    decideMany: later((data: FormData): BatchDecisionState => {
      const decision = text(data, 'decision') === 'approve' ? 'approve' : 'reject';
      const requestIds = data.getAll('requestId').filter((id): id is string => typeof id === 'string');
      const outcome = apply((state) => decideRequests(state, tryAs, { requestIds, decision }));
      if (!outcome.ok) return { status: 'error', message: outcome.message };
      const answer = decidedTogetherAnswer(decision, outcome.batch!);
      return answer.status === 'done' ? { ...answer, message: `Practice: ${answer.message}` } : answer;
    }),

    saveSizeList: later((data: FormData) => 
      read(readSizeListForm(data), (list) =>
        run((state) => saveList(state, tryAs, { kind: 'size_list', list }), 'Size list saved.'),
      )),

    saveTag: later((data: FormData) => 
      read(readTagForm(data), ({ kind, tag }) => run((state) => saveList(state, tryAs, { kind, tag }), 'Saved.'))),

    saveLimit: later((data: FormData) => 
      read(readLimitForm(data), (input) => run((state) => setLowStockLimit(state, tryAs, input), 'Low-stock limit saved.'))),

    saveSilver: later((data: FormData) => 
      read(readCategoryForm(data), (input) => {
        const answer = run((state) => saveSilver(state, tryAs, input), SAVED_PRICES_STAY);
        if (input.id === undefined && answer.status === 'saved') added(`Added “${input.name}”.`);
        return answer;
      })),

    saveSettings: later((data: FormData) => {
      // The real reader also wants a GST number, which practice neither asks for nor keeps.
      const boxes = new FormData();
      for (const [name, value] of data.entries()) boxes.set(name, value);
      boxes.set('gstNumber', 'PRACTICE');
      boxes.set('expectedVersion', '0');
      return read(readSettingsForm(boxes), ({ rounding, gst }) =>
        run((state) => saveSettings(state, tryAs, { rounding, gst }), SAVED_PRICES_STAY),
      );
    }),

    saveWhatsapp: later((data: FormData) => {
      // Practice keeps no version.
      const boxes = new FormData();
      for (const [name, value] of data.entries()) boxes.set(name, value);
      boxes.set('expectedVersion', '0');
      return read(readWhatsappForm(boxes), ({ enabled, number }) =>
        run((state) => saveWhatsapp(state, tryAs, { enabled, number }), 'Saved. This is practice: the real shop is not changed.'),
      );
    }),

    decide: later((data: FormData): DecisionState => {
      const requestId = text(data, 'requestId');
      const decision = text(data, 'decision') === 'approve' ? 'approve' : 'reject';
      const outcome = apply((state) => decideRequest(state, tryAs, { requestId, decision }));
      if (!outcome.ok) return { status: 'error', requestId, message: outcome.message };
      return {
        status: 'success',
        requestId,
        message: decision === 'approve' ? 'Practice: Approved. The change applies now.' : 'Practice: Rejected. Nothing changed.',
      };
    }),
  };
}

export type PracticeAnswers = ReturnType<typeof practiceAnswers>;
