/**
 * The buttons of the product page in practice, answering as the server's form actions do: publish
 * and the rest of a product's life, pieces, prices and offers. Where a practice action exists it is
 * used; what the server also checks (the version sent) is checked here.
 */
import { can } from '@argiva/domain';
import { WITHDRAWN_MESSAGE } from '../../../../lib/pricing-answer';
import { refusedAt, type RefusalFields } from '../../../../lib/product-answer';
import { MESSAGES, refuse, type PricingRefusalReason } from '../../../../lib/refusal-messages';
import type { ProductDesk } from '../../../../modules/products/desk';
import type { PricingFormState } from '../../form-state';
import type { FormAction } from '../../products/step-form';
import { archive, copyProduct } from './catalog-actions';
import { bumpVersions, targetIdsOf } from './change';
import type { PhotoUrls } from './photo-urls';
import { answered, once, PRACTICE_ENDED, reasonOf, transact, type PracticeHost } from './practice-host';
import { practiceAnswers } from './practice-answers';
import { findTarget } from './pricing';
import { setPublished } from './publish-actions';
import type { PracticeProduct, PracticeProducts } from './types';

export interface FormOptions {
  urls: PhotoUrls;
  /** A copy was made: show it, as the real screen goes to it. */
  openProduct?: ((productId: string) => void) | undefined;
}

/** How long after archiving an Undo is taken, as on the server. */
const UNDO_ARCHIVE_MS = 60_000;

const text = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};
const sentVersion = (data: FormData): number => Number(text(data, 'expectedVersion') || Number.NaN);
const versionOf = (record: { version?: number | undefined }) => record.version ?? 1;

export const failed = (message: string): PricingFormState => ({ status: 'error', message });
const refusedFor = (reason: PricingRefusalReason, message?: string, fields?: RefusalFields) => refusedAt(refuse(reason, message), fields);

/** A form's answer, never thrown and never from a practice that has ended. */
export const formAction =
  (host: PracticeHost, work: (data: FormData) => PricingFormState | Promise<PricingFormState>): FormAction =>
  async (data) => {
    try {
      return await answered<PricingFormState | Promise<PricingFormState>>(host, failed, () => work(data));
    } catch {
      return failed(MESSAGES.unavailable);
    }
  };

/** A practice answer's refusal with the box and the reload the server would give it. */
export function asServer(answer: PricingFormState, fields: RefusalFields = {}): PricingFormState {
  if (answer.status !== 'error' || answer.field) return answer;
  const reason = reasonOf(answer.message);
  return reason ? refusedFor(reason, answer.message, fields) : answer;
}

/** The screen shows these messages as they are, so they say themselves that this was practice. */
const inPractice = (answer: PricingFormState): PricingFormState =>
  // The price table knows a request taken back by its exact words.
  answer.status === 'saved' && answer.message !== WITHDRAWN_MESSAGE ? { ...answer, message: `Practice: ${answer.message}` } : answer;

type Lived = { state: PracticeProducts; answer: PricingFormState };

/** Publish, unpublish, archive, restore and Undo: the product and version first, as on the server. */
function lifecycle(
  host: PracticeHost,
  work: (state: PracticeProducts, product: PracticeProduct, data: FormData) => { state: PracticeProducts; message: string; setAside?: { prices: number; offers: number } } | PricingFormState,
): FormAction {
  return formAction(host, (data) => {
    if (!can(host.role, 'products.manage')) return refusedFor('forbidden');
    const version = sentVersion(data);
    if (!Number.isSafeInteger(version)) return refusedFor('invalid_details');
    const answer = transact(host, (state): Lived => {
      const product = state.products.find((one) => one.id === text(data, 'id'));
      if (!product) return { state, answer: refusedFor('not_found') };
      if (versionOf(product) !== version) {
        // Publishing says it is archived before it says it is out of date.
        const reason = product.state === 'archived' && data.has('seenPrices') ? 'archived' : 'stale';
        return { state, answer: refusedFor(reason) };
      }
      const done = work(state, product, data);
      if (!('state' in done)) return { state, answer: done };
      const after = done.state.products.find((one) => one.id === product.id)!;
      return {
        state: done.state,
        answer: {
          status: 'saved',
          message: done.message,
          target: { id: after.id, version: versionOf(after) },
          ...(done.setAside ? { setAside: done.setAside } : {}),
        },
      };
    });
    return answer ?? failed(PRACTICE_ENDED);
  });
}

const publishing = (host: PracticeHost, publish: boolean) =>
  lifecycle(host, (state, product, data) => {
    // Not sent, it matches no priced product, so nothing is published unseen.
    const outcome = setPublished(state, host.role, {
      productId: product.id,
      publish,
      ...(publish ? { seenPrices: text(data, 'seenPrices') } : {}),
    });
    if (!outcome.ok) return asServer(failed(outcome.message));
    const message = publish
      ? 'Published. In practice nothing changes in the shop: practice products are never shown to shoppers.'
      : 'Unpublished. It is a draft again.';
    return { state: outcome.state, message };
  });

/** Changes the kept product of an outcome's state, which is a copy of its own. */
function mark(state: PracticeProducts, productId: string, marks: Pick<PracticeProduct, 'archivedFrom' | 'archivedAt'>): PracticeProducts {
  const product = state.products.find((one) => one.id === productId)!;
  if (marks.archivedFrom) Object.assign(product, marks);
  else {
    delete product.archivedFrom;
    delete product.archivedAt;
  }
  return state;
}

const archiving = (host: PracticeHost) =>
  lifecycle(host, (state, product) => {
    const targets = targetIdsOf(product);
    const setAside = {
      prices: state.requests.filter((one) => targets.includes(one.targetId)).length,
      offers: state.offerRequests.filter((one) => [product.id, ...targets].includes(one.targetId)).length,
    };
    const outcome = archive(state, host.role, { productId: product.id });
    if (!outcome.ok) return asServer(failed(outcome.message));
    const marks = { archivedFrom: product.state === 'published' ? ('published' as const) : ('draft' as const), archivedAt: new Date().toISOString() };
    return { state: mark(outcome.state, product.id, marks), message: 'Archived. It can be restored at any time.', setAside };
  });

const restoring = (host: PracticeHost) =>
  lifecycle(host, (state, product) => {
    const outcome = archive(state, host.role, { productId: product.id, restore: true });
    if (!outcome.ok) return asServer(failed(outcome.message));
    return { state: mark(outcome.state, product.id, {}), message: 'Brought back as a draft.' };
  });

const undoing = (host: PracticeHost) =>
  lifecycle(host, (state, product) => {
    if (product.state !== 'archived') return refusedFor('nothing_changed');
    if (!product.archivedFrom || !product.archivedAt || Date.now() - Date.parse(product.archivedAt) > UNDO_ARCHIVE_MS) {
      return refusedFor('undo_expired');
    }
    const restored = archive(state, host.role, { productId: product.id, restore: true });
    if (!restored.ok) return asServer(failed(restored.message));
    mark(restored.state, product.id, {});
    if (product.archivedFrom === 'draft') return { state: restored.state, message: 'Put back as a draft.' };
    // Live again only if Publish would take it now.
    const live = setPublished(restored.state, host.role, { productId: product.id, publish: true });
    if (!live.ok) return { state: restored.state, message: `Put back as a draft. ${live.message}` };
    // One save: the version moves on once.
    bumpVersions(state, live.state);
    return { state: live.state, message: 'Put back. It is live again.' };
  });

const copying = (host: PracticeHost, openProduct: FormOptions['openProduct']) =>
  formAction(host, (data) => {
    if (!can(host.role, 'products.edit')) return refusedFor('forbidden');
    const productId = text(data, 'id');
    const token = text(data, 'token');
    if (!token) return refusedFor('invalid_details');
    const answer = once<PricingFormState>(
      host,
      token,
      `copy:${productId}`,
      () => {
        const outcome = host.apply((state) => copyProduct(state, host.role, { productId }));
        return outcome.ok
          ? { status: 'saved', message: 'Copied.', target: { id: outcome.id!, version: 1 } }
          : asServer(failed(outcome.message));
      },
      (one) => one.status === 'saved',
      () => refusedFor('invalid_details'),
    );
    if (answer.status === 'saved') openProduct?.(answer.target!.id!);
    return answer;
  });

type Forms = Pick<
  ProductDesk,
  'saveWeight' | 'addPieces' | 'movePiece' | 'savePrice' | 'saveOffer' | 'publish' | 'unpublish' | 'archive' | 'restore' | 'undoArchive' | 'copy'
>;

export function practiceForms(host: PracticeHost, { openProduct }: FormOptions): Forms {
  const answers = practiceAnswers({ tryAs: host.role, apply: host.apply, added: () => {} });

  /** `outOfDate` is asked only of a role that may do it, so that others are told that first. */
  const checked = (
    action: (data: FormData) => Promise<PricingFormState>,
    outOfDate: (state: PracticeProducts, data: FormData) => boolean,
    fields: (data: FormData) => RefusalFields = () => ({}),
  ) =>
    formAction(host, async (data) =>
      outOfDate(host.read()!, data) ? refusedFor('stale') : inPractice(asServer(await action(data), fields(data))),
    );

  const pieceMoved = (state: PracticeProducts, data: FormData) => {
    const product = state.products.find((one) => one.pieces.some((piece) => piece.id === text(data, 'pieceId')));
    const piece = product?.pieces.find((one) => one.id === text(data, 'pieceId'));
    return !!piece && product!.state !== 'archived' && versionOf(piece) !== sentVersion(data);
  };

  return {
    saveWeight: checked(
      answers.saveWeight,
      (state, data) => can(host.role, 'products.edit') && pieceMoved(state, data),
      () => ({ invalid_item_weight: 'weight' }),
    ),
    movePiece: checked(answers.movePiece, (state, data) => can(host.role, 'stock.edit') && pieceMoved(state, data)),
    addPieces: checked(
      answers.addPieces,
      (state, data) => {
        const product = state.products.find((one) => one.id === text(data, 'productId'));
        return (
          can(host.role, 'stock.edit') && !!product && product.state !== 'archived' && product.tracking === 'piece' && versionOf(product) !== sentVersion(data)
        );
      },
      (data): RefusalFields => (data.has('weights') ? { invalid_item_weight: 'weights' } : {}),
    ),
    savePrice: checked(
      answers.savePrice,
      (state, data) => {
        const target = findTarget(state, { type: text(data, 'targetType') === 'piece' ? 'piece' : 'size', id: text(data, 'targetId') });
        return can(host.role, 'products.price') && !!target && target.product.state !== 'archived' && target.own.priceVersion !== sentVersion(data);
      },
      () => ({ invalid_price: 'price', no_price: 'price' }),
    ),
    // The practice action checks the offer's version itself.
    saveOffer: checked(
      answers.saveOffer,
      () => false,
      () => ({
        invalid_offer_value: 'value',
        offer_not_lower: 'value',
        offer_no_price: 'value',
        invalid_offer_dates: 'startsOn',
        offer_dates_order: 'endsOn',
        offer_ended: 'endsOn',
      }),
    ),
    publish: publishing(host, true),
    unpublish: publishing(host, false),
    archive: archiving(host),
    restore: restoring(host),
    undoArchive: undoing(host),
    copy: copying(host, openProduct),
  };
}

/** The charges forms of the offers and charges page: for the product, and for one piece of its own. */
export function practiceCharges(host: PracticeHost): { saveCharges: FormAction; savePieceCharges: FormAction } {
  const answers = practiceAnswers({ tryAs: host.role, apply: host.apply, added: () => {} });
  const action = (work: (data: FormData) => Promise<PricingFormState>) =>
    formAction(host, async (data) => inPractice(asServer(await work(data))));
  return { saveCharges: action(answers.saveCharges), savePieceCharges: action(answers.savePieceCharges) };
}
