/**
 * Everything a product screen may ask for. The real page fills it with the server (`realDesk`),
 * Practice with its own store, so that no screen is built twice. It holds what has a server side
 * today: the size table (`saveTable`), clearing a price and `previewHref` join it when theirs exist.
 */
import {
  addPiecesAction,
  archiveProductAction,
  copyProductAction,
  movePieceAction,
  restoreProductAction,
  saveOfferAction,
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
import { saveSetupAction, type SetupAnswer, type SetupChange } from '../../app/admin/(signed-in)/products/setup-actions';
import type { PhotoStepActions } from '../../components/admin/products/photos-step';
import type { UploadServer } from '../../components/admin/products/photos-flow';
import type { FormAction } from '../../components/admin/products/step-form';
import type { Viewer } from '../../server/auth/guard';
import { browserSaves } from './saves/browser';
import type { SaveEngineOptions } from './saves/engine';

export type { SetupAnswer, SetupChange };

export interface ProductDesk {
  space: 'real' | 'practice';
  role: Viewer['role'];
  /** Who is signed in; kept changes are theirs alone. */
  person: string;
  /** What the saving engine needs from around it; its `send` is `saveField`. */
  saves: () => Pick<SaveEngineOptions, 'person' | 'send' | 'store' | 'now' | 'wait' | 'token' | 'online' | 'identity' | 'locks'>;
  saveField: SaveEngineOptions['send'];
  /** "Are the pieces different?" and how the price is set: not fields, so they are not saved as typed. */
  saveSetup: (change: SetupChange) => Promise<SetupAnswer>;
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
    saveSetup: (change) => saveSetupAction({ ...change, person: viewer.id }),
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
