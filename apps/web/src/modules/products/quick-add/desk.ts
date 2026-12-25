/**
 * What Quick add may ask for. The real one is made from the product page's desk; Practice gives its
 * own, so the sheet is not built twice.
 */
import { codeTakenAction, careFromLastAction, nextCodeAction, quickAddAction } from '../../../app/admin/(signed-in)/products/quick-add-actions';
import type { UploadServer } from '../../../components/admin/products/photos-flow';
import type { PricingResult } from '../../../lib/refusal-messages';
import type { QuickAdded, QuickAddInput } from '../../../server/admin/quick-add';
import type { Viewer } from '../../../server/auth/guard';
import { realDesk, type ProductDesk } from '../desk';

export interface QuickAddDesk extends Pick<ProductDesk, 'space' | 'role' | 'person' | 'mayStillSave' | 'publish' | 'unpublish'> {
  photos: UploadServer;
  /** As `Signal<boolean>`, with functions that may be passed on by themselves. */
  online: { get: () => boolean; subscribe: (listener: () => void) => () => void };
  token: () => string;
  quickAdd: {
    create: (input: QuickAddInput) => Promise<PricingResult<QuickAdded>>;
    careFrom: (categoryId: string) => Promise<{ care: string; from: string } | null>;
    codeTaken: (code: string) => Promise<boolean>;
    /** The next free code of a category, or null. */
    nextCode: (categoryId: string) => Promise<string | null>;
  };
}

export function realQuickAddDesk(viewer: { id: string; role: Viewer['role'] }): QuickAddDesk {
  const desk = realDesk(viewer);
  const { online, token } = desk.saves();
  return {
    space: desk.space,
    role: desk.role,
    person: desk.person,
    mayStillSave: desk.mayStillSave,
    publish: desk.publish,
    unpublish: desk.unpublish,
    photos: desk.photos,
    online,
    token,
    quickAdd: {
      create: (input) => quickAddAction({ ...input, person: viewer.id }),
      careFrom: careFromLastAction,
      codeTaken: codeTakenAction,
      nextCode: nextCodeAction,
    },
  };
}
