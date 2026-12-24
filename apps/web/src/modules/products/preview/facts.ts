/** What the preview's band knows, and the words it says. */
import { MESSAGES, PUBLISH_CATEGORY_DEACTIVATED, PUBLISH_SILVER_DEACTIVATED } from '../../../lib/refusal-messages';
import type { PreviewPage } from '../../../server/admin/preview';
import { MISSING } from '../list/words';

export type Facts = Pick<PreviewPage, 'state' | 'customersSee' | 'missing' | 'blockers' | 'hasWaiting' | 'samplesLeftOut'>;

/** The answer to "how is it now?", asked without leaving the page. */
export type CheckAnswer = { status: 'ok'; facts: Facts } | { status: 'signed_out' | 'forbidden' | 'not_found' };

/** Messages between the band page and its frame. */
export const SAY = 'argiva-preview-say';
export const REFRESH = 'argiva-preview-refresh';

export const factsOf = ({ state, customersSee, missing, blockers, hasWaiting, samplesLeftOut }: Facts): Facts => ({
  state,
  customersSee,
  missing,
  blockers,
  hasWaiting,
  samplesLeftOut,
});

/** The first sentence of a refusal: the rest names a step that the one-page product screen has not. */
const first = (message: string) => message.slice(0, message.indexOf('.') + 1);

const BLOCKERS: Record<Facts['blockers'][number], string> = {
  category_off: first(PUBLISH_CATEGORY_DEACTIVATED),
  silver_retired: first(PUBLISH_SILVER_DEACTIVATED),
  sample_photo: MESSAGES.sample_photo,
};

export function bandMessage(facts: Facts, { waiting, practice }: { waiting: boolean; practice: boolean }): string {
  if (practice) return 'Preview. Practice only. Customers never see this.';
  if (waiting) return 'Preview with waiting prices. Customers do not see these.';
  if (facts.state === 'archived') return 'Preview. This product is archived. Customers cannot see it.';
  if (facts.customersSee) return 'Preview. This product is live: customers see this page now.';
  // Published and still unseen: its category is off, and "cannot be published" would be wrong.
  if (facts.state === 'published') return 'Preview. Customers cannot see this. This product’s shop category is deactivated.';
  const missing = facts.missing.length ? [`Missing: ${facts.missing.map((item) => MISSING[item]).join(', ')}.`] : [];
  return ['Preview. Customers cannot see this yet.', ...missing, ...facts.blockers.map((one) => BLOCKERS[one])].join(' ');
}
