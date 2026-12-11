/**
 * What the real screens' forms call in practice, instead of server actions: each reads the boxes with
 * the real readers, runs the practice action and answers as the real one does. Nothing is sent.
 */
import { can, type PieceState } from '@argiva/domain';
import { decidedTogetherAnswer, publishedAnswer, savedAnswer, unreadAnswer } from '../../../../lib/pricing-answer';
import { readCategoryForm, readSettingsForm, readWhatsappForm, type Read } from '../../../../lib/pricing-form';
import { keptOverrides } from '../../../../lib/product-charges';
import {
  readDetailsForm,
  readLimitForm,
  readOfferForm,
  readOverridesForm,
  readPieceWeightForm,
  readPiecesForm,
  readPriceForm,
  readQuantityForm,
  readSizeListForm,
  readSizesForm,
  readTagForm,
} from '../../../../lib/product-form';
import { PIECE_STATE_LABELS } from '../../../../lib/product-labels';
import { MESSAGES } from '../../../../lib/refusal-messages';
import { quickRefusal, type UploadProblem, type UploadStage, type UploadTarget } from '../../products/photos-flow';
import type { BatchDecisionState, CodeState, DecisionState, PricingFormState, PublishState } from '../../form-state';
import type { PublishRowInput } from '../../prices/types';
import { archive, copyProduct, saveList, saveProduct, suggestCode } from './catalog-actions';
import { addPhoto, removePhoto, reorderPhotos, replacePhoto, setPhotoAlt } from './photo-actions';
import type { PhotoUrls } from './photo-urls';
import { setPublished } from './publish-actions';
import { saveOffer } from './offer-actions';
import { decideRequest, decideRequests, publishPrices, savePrice, saveSettings, saveSilver } from './price-actions';
import { saveWhatsapp } from './whatsapp-action';
import { addPieces, movePiece, saveSizes, setLowStockLimit, setQuantity, updatePiece } from './stock-actions';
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
  /** A new product, or a copy, was made: show it. */
  openProduct: (id: string, step: 'details' | 'sizes') => void;
  /** A silver category was added. */
  added: (message: string) => void;
  /** Where this page's practice photos are shown from. */
  urls: PhotoUrls;
}

export function practiceAnswers({ tryAs, apply, openProduct, added, urls }: PracticeWork) {
  /** Runs one action and says how it went. */
  const run = (action: (state: PracticeProducts) => Outcome, message: string | ((done: Done) => string)): PricingFormState => {
    const outcome = apply(action);
    if (!outcome.ok) return refused(outcome.message);
    return { status: 'saved', message: typeof message === 'string' ? message : message(outcome) };
  };
  /** The same, after reading the boxes. */
  const read = <T,>(result: Read<T>, then: (input: T) => PricingFormState): PricingFormState =>
    result.ok ? then(result.input) : unreadAnswer(result);

  const lifecycle = (restore: boolean) =>
    later((data: FormData) =>
      run(
        (state) => archive(state, tryAs, { productId: text(data, 'id'), restore }),
        restore ? 'Restored as a draft.' : 'Archived. It can be restored at any time.',
      ),
    );

  const publishing = (publish: boolean) =>
    later((data: FormData) =>
      run(
        (state) => setPublished(state, tryAs, { productId: text(data, 'id'), publish }),
        publish
          ? 'Published. In practice nothing changes in the shop: practice products are never shown to shoppers.'
          : 'Unpublished. It is a draft again.',
      ),
    );

  /** Practice photos: chosen on this device, shown from it, never sent anywhere. */
  const photos = {
    upload: (file: File, target: UploadTarget, onStage: (stage: UploadStage) => void): Promise<UploadProblem | null> => {
      const refusal = quickRefusal(file);
      if (refusal) return Promise.resolve({ message: refusal });
      onStage('preparing');
      const outcome = apply((state) =>
        target.replacesPhotoId === null
          ? addPhoto(state, tryAs, { productId: target.productId, pieceId: target.pieceId })
          : replacePhoto(state, tryAs, { photoId: target.replacesPhotoId }),
      );
      if (!outcome.ok) return Promise.resolve({ message: outcome.message });
      urls.hold(outcome.id!, file);
      return Promise.resolve(null);
    },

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
    publishProduct: publishing(true),
    unpublishProduct: publishing(false),
    saveDetails: later((data: FormData) => 
      read(readDetailsForm(data), ({ id, ...draft }) => {
        let made: string | undefined;
        const answer = run((state) => {
          const current = state.products.find((one) => one.id === id);
          const outcome = saveProduct(state, tryAs, {
            ...draft,
            ...(current ? { lineOverrides: keptOverrides(can(tryAs, 'products.price'), current, draft) } : {}),
            id,
          });
          if (outcome.ok && id === undefined) made = outcome.id;
          return outcome;
        }, id === undefined ? 'Saved as a draft.' : 'Details saved.');
        if (made) openProduct(made, 'sizes');
        return answer;
      })),

    suggestCode: (state: PracticeProducts) =>
      later((categoryId: string): CodeState => {
        if (!categoryId) return { status: 'error', message: 'Choose a shop category first.' };
        const code = suggestCode(state, categoryId);
        return code ? { status: 'code', code } : { status: 'error', message: MESSAGES.invalid_category };
      }),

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

    saveSizes: later((data: FormData) => 
      read(readSizesForm(data), (input) => run((state) => saveSizes(state, tryAs, input), 'Sizes saved.'))),

    setQuantity: later((data: FormData) => 
      read(readQuantityForm(data), (input) => run((state) => setQuantity(state, tryAs, input), 'Quantity saved.'))),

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

    /** The Prices screens: what publishing says, each price left out named with its reason. */
    publishPrices: later((rows: PublishRowInput[]): PublishState => {
      const outcome = apply((state) => publishPrices(state, tryAs, rows));
      return outcome.ok ? publishedAnswer(outcome.publish!) : { status: 'error', message: outcome.message };
    }),

    /** Several requests, prices and offers, decided at once by the Owner. */
    decideMany: later((data: FormData): BatchDecisionState => {
      const decision = text(data, 'decision') === 'approve' ? 'approve' : 'reject';
      const requestIds = data.getAll('requestId').filter((id): id is string => typeof id === 'string');
      const outcome = apply((state) => decideRequests(state, tryAs, { requestIds, decision }));
      return outcome.ok ? decidedTogetherAnswer(decision, outcome.batch!) : { status: 'error', message: outcome.message };
    }),

    copyProduct: later((data: FormData) => {
      let made: string | undefined;
      const answer = run((state) => {
        const outcome = copyProduct(state, tryAs, { productId: text(data, 'id') });
        if (outcome.ok) made = outcome.id;
        return outcome;
      }, 'Copied.');
      if (made) openProduct(made, 'details');
      return answer;
    }),

    archiveProduct: lifecycle(false),
    restoreProduct: lifecycle(true),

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
        message: decision === 'approve' ? 'Approved. The change applies now.' : 'Rejected. Nothing changed.',
      };
    }),
  };
}

export type PracticeAnswers = ReturnType<typeof practiceAnswers>;
