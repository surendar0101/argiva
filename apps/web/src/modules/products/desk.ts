/**
 * Everything a product screen may ask for. The real page fills it with the server (`realDesk`),
 * Practice with its own store, so that no screen is built twice. It holds what has a server side
 * today: clearing a price joins it when its own exists.
 */
import {
  addPiecesAction,
  archiveProductAction,
  copyProductAction,
  movePieceAction,
  restoreProductAction,
  saveOfferAction,
  savePieceWeightAction,
  savePriceAction,
  undoArchiveAction,
} from '../../app/admin/(signed-in)/products/actions';
import {
  cancelPhotoUploadAction,
  finishPhotoUploadAction,
  removePhotoAction,
  reorderPhotosAction,
  requestPhotoUploadAction,
  savePhotoAltAction,
} from '../../app/admin/(signed-in)/products/photo-actions';
import { publishProductAction, unpublishProductAction } from '../../app/admin/(signed-in)/products/publish-actions';
import { saveStockTableAction } from '../../app/admin/(signed-in)/products/stock-actions';
import { saveSetupAction, type SetupAnswer, type SetupChange } from '../../app/admin/(signed-in)/products/setup-actions';
import type { PhotoStepActions } from '../../components/admin/products/photos-step';
import type { UploadServer } from '../../components/admin/products/photos-flow';
import type { FormAction } from '../../components/admin/products/step-form';
import { refuse, type PricingRefusal } from '../../lib/refusal-messages';
import type { Viewer } from '../../server/auth/guard';
import type { SaveStockTableInput, StockTableSaved } from '../../server/admin/stock-table';
import type { PricingResult } from '../../server/admin/pricing-shared';
import { browserSaves } from './saves/browser';
import { SEND_LIMIT_MS, type SaveEngineOptions } from './saves/engine';

export type { SetupAnswer, SetupChange };

export interface ProductDesk {
  space: 'real' | 'practice';
  role: Viewer['role'];
  /** Who is signed in; kept changes are theirs alone. */
  person: string;
  /** What the saving engine needs from around it; its `send` is `saveField`. */
  saves: () => Pick<SaveEngineOptions, 'person' | 'send' | 'store' | 'now' | 'wait' | 'token' | 'online' | 'identity' | 'locks'>;
  saveField: SaveEngineOptions['send'];
  /** The address of a product's preview. Practice has one of its own, so it never opens the real shop's. */
  previewHref: (productId: string) => string;
  /** "Are the pieces different?" and how the price is set: not fields, so they are not saved as typed. */
  saveSetup: (change: SetupChange) => Promise<SetupAnswer>;
  /** The one Save of the size table. It never redirects. */
  saveTable: (input: SaveStockTableInput) => Promise<PricingResult<StockTableSaved>>;
  /**
   * Asked before every button save: an action that finds the sign-in ended leaves the page, and what
   * was typed with it. Says why nothing can be saved now, or null.
   */
  mayStillSave: (productId: string) => Promise<PricingRefusal | null>;
  saveWeight: FormAction;
  addPieces: FormAction;
  movePiece: FormAction;
  savePrice: FormAction;
  saveOffer: FormAction;
  publish: FormAction;
  unpublish: FormAction;
  archive: FormAction;
  restore: FormAction;
  undoArchive: FormAction;
  copy: FormAction;
  photos: UploadServer & Omit<PhotoStepActions, 'upload'>;
}

export function realDesk(viewer: { id: string; role: Viewer['role'] }): ProductDesk {
  const saves = browserSaves(viewer.id);
  return {
    space: 'real',
    role: viewer.role,
    person: viewer.id,
    saves: () => saves,
    saveField: saves.send,
    previewHref: (productId) => `/admin/preview/products/${encodeURIComponent(productId)}`,
    saveSetup: (change) => saveSetupAction({ ...change, person: viewer.id }),
    saveTable: (input) => saveStockTableAction({ ...input, person: viewer.id }),
    // Asked through the field address, which is not a server action: an action that finds the sign-in
    // ended drops its cookie, and Next then draws the page again, which sends it to sign in. Asked
    // for no product, so nothing is read or saved for someone still signed in.
    mayStillSave: async (productId) => {
      const probe = { person: viewer.id, productId: '', field: 'name' as const, base: null, value: null, token: productId, seenVersion: 0 };
      const answer = await saves.send(probe, { signal: AbortSignal.timeout(SEND_LIMIT_MS), keepalive: false });
      if (answer.status === 'signed_out') {
        return refuse('signed_out', 'You are signed out, so nothing was saved. Sign in again in another tab, then save here.');
      }
      return answer.status === 'other_person' ? refuse('other_person') : null;
    },
    saveWeight: savePieceWeightAction,
    addPieces: addPiecesAction,
    movePiece: movePieceAction,
    savePrice: savePriceAction,
    saveOffer: saveOfferAction,
    publish: publishProductAction,
    unpublish: unpublishProductAction,
    archive: archiveProductAction,
    restore: restoreProductAction,
    undoArchive: undoArchiveAction,
    copy: copyProductAction,
    photos: {
      request: requestPhotoUploadAction,
      finish: finishPhotoUploadAction,
      cancel: cancelPhotoUploadAction,
      reorder: reorderPhotosAction,
      remove: removePhotoAction,
      saveAlt: savePhotoAltAction,
    },
  };
}
