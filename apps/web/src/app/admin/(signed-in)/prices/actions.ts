'use server';

/**
 * What the price screens ask of the server: one action for each call of `PriceDesk`. Each answers as
 * its service does, and the service reads and checks everything sent. `person` is whose screen it is:
 * it only refuses (`openAdminSaveAs`), and an ended sign-in is answered rather than redirected, so
 * what is ticked and typed stays on the screen.
 */
import type { AdminAction } from '@argiva/domain';
import { revalidatePath } from 'next/cache';
import type { Viewer } from '../../../../server/auth/guard';
import { listAllOffers, previewOffers, saveOffers } from '../../../../server/admin/bulk-offers';
import { listCategories } from '../../../../server/admin/categories';
import { openAdminSaveAs } from '../../../../server/admin/open-admin';
import { listPieceRatePrices, listPriceReview, publishPrices } from '../../../../server/admin/price-review';
import { listWaitingRates, saveRates } from '../../../../server/admin/rate-change';
import { whyPrice } from '../../../../server/admin/why-price';

async function gated<T>(action: AdminAction, person: string, call: (viewer: Viewer) => Promise<T>) {
  const gate = await openAdminSaveAs(action, person);
  return gate.allowed ? call(gate.viewer) : gate.refusal;
}

/** A call that changes something: the admin is drawn again, with the count of prices out of date. */
async function changing<T extends { ok: boolean }>(action: AdminAction, person: string, call: (viewer: Viewer) => Promise<T>) {
  const result = await gated(action, person, call);
  if (result.ok) revalidatePath('/admin', 'layout');
  return result;
}

export async function saveRatesAction(input: Parameters<typeof saveRates>[1], person: string) {
  return changing('pricing.edit', person, (viewer) => saveRates(viewer, input));
}

export async function reviewAction(input: Parameters<typeof listPriceReview>[1], person: string) {
  return gated('products.price', person, (viewer) => listPriceReview(viewer, { proposed: input?.proposed }));
}

export async function publishAction(input: Parameters<typeof publishPrices>[1], person: string) {
  return changing('products.price', person, (viewer) => publishPrices(viewer, input));
}

export async function whyAction(input: Parameters<typeof whyPrice>[1], person: string) {
  return gated('products.price', person, (viewer) => whyPrice(viewer, input));
}

export async function pieceRateAction(person: string) {
  return gated('products.price', person, (viewer) => listPieceRatePrices(viewer));
}

export async function previewOffersAction(input: Parameters<typeof previewOffers>[1], person: string) {
  return gated('products.price', person, (viewer) => previewOffers(viewer, input));
}

export async function saveOffersAction(input: Parameters<typeof saveOffers>[1], person: string) {
  return changing('products.price', person, (viewer) => saveOffers(viewer, input));
}

export async function offersAction(person: string) {
  return gated('products.price', person, (viewer) => listAllOffers(viewer));
}

/** Every silver category with what a rate change needs: its rate, and the version to send back. */
export async function silverRatesAction(person: string) {
  return gated('products.price', person, async (viewer) => {
    const listed = await listCategories(viewer);
    if (!listed.ok) return listed;
    const rates = await listWaitingRates(viewer);
    if (!rates.ok) return rates;
    return {
      ok: true as const,
      categories: listed.categories.map(({ id, name, ratePaisePerGram, version, active, updatedAt }) => ({
        waitingPaise: rates.waiting[id] ?? null,
        id,
        name,
        ratePaisePerGram,
        version,
        active,
        updatedAt,
      })),
    };
  });
}
