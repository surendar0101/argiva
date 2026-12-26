/**
 * What select mode on the practice product list asks for, answered from practice. Offers go through
 * the practice price desk, and "Change prices" hands the ticked products to the practice Prices
 * screen under practice's own key. Nothing is sent to the server.
 */
import type { ThemeId } from '@argiva/design-tokens';
import { pickedKey } from '../../../../lib/clear-price-work';
import { PER_CALL, type BulkDesk } from '../../../../modules/products/list/bulk';
import type { PhotoUrls } from './photo-urls';
import { answered, ended, type PracticeHost } from './practice-host';
import { practiceList } from './practice-list';
import { practicePriceDesk } from './practice-price-desk';

export function practiceBulkDesk({
  lookId,
  open,
  ...host
}: PracticeHost & { urls: PhotoUrls; lookId: ThemeId; open: (to: string) => void }): BulkDesk {
  const prices = practicePriceDesk(host);
  const person = prices.person;
  return {
    space: 'practice',
    person,
    lookId,
    matching: (query) =>
      answered<Awaited<ReturnType<BulkDesk['matching']>>>(host, ended, () => {
        const { rows } = practiceList(host.read()!, query, host.role, host.urls);
        return { ok: true, ids: rows.slice(0, PER_CALL).map((row) => row.id), total: rows.length };
      }),
    preview: prices.previewOffers,
    save: prices.saveOffers,
    changePrices: (productIds) => {
      try {
        // Change many reads this once and forgets it (modules/prices/many/use-many.ts).
        window.sessionStorage.setItem(pickedKey('practice', person), JSON.stringify(productIds));
      } catch {
        return false;
      }
      open('/admin/prices?tab=many');
      return true;
    },
  };
}
