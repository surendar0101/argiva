/**
 * Practice's own desk (modules/products/desk.ts), so that the product screens run on practice data
 * without a second copy of them. Everything is read and written in this browser: no server action
 * and no request. Once practice has ended (cleared at sign-out) every call says so.
 */
import { refuse } from '../../../../lib/refusal-messages';
import type { ProductDesk } from '../../../../modules/products/desk';
import type { QuickAddDesk } from '../../../../modules/products/quick-add/desk';
import { browserSaves } from '../../../../modules/products/saves/browser';
import { practiceForms, type FormOptions } from './practice-forms';
import { answered, type PracticeHost } from './practice-host';
import { practicePhotos } from './practice-photos';
import { practiceQuickAdd } from './practice-quick-add';
import { practiceSaves } from './practice-saves';

export { PRACTICE_ENDED } from './practice-host';

export type PracticeDeskOptions = PracticeHost & FormOptions;

/**
 * `apply` and `read` are `usePractice`'s, and `apply` must stay the same function for as long as the
 * page is open: what was sent is remembered by it.
 */
export function practiceDesk(options: PracticeDeskOptions): ProductDesk {
  const saves = practiceSaves(options);
  // Nothing is sent, so practice is never offline. Who is signed in is watched as for the real one.
  const engine = { ...browserSaves(options.userId), send: saves.saveField, online: { get: () => true, subscribe: () => () => {} } };
  return {
    space: 'practice',
    role: options.role,
    person: options.userId,
    saves: () => engine,
    ...saves,
    // An address of practice's own, never the real shop's preview.
    previewHref: (productId) => `/admin/playground/preview/products/${encodeURIComponent(productId)}?role=${options.role}`,
    mayStillSave: () => answered(options, (message) => refuse('signed_out', message), () => null),
    ...practiceForms(options, options),
    photos: practicePhotos(options, options.urls),
  };
}

export function practiceQuickAddDesk(options: PracticeDeskOptions): QuickAddDesk {
  const desk = practiceDesk(options);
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
    quickAdd: practiceQuickAdd(options),
  };
}
