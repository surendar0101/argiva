/**
 * The Prices screen in practice: the real one (modules/prices), given practice's own desk. Nothing is
 * sent anywhere; what is published here changes practice products only.
 */
import type { ThemeId } from '@argiva/design-tokens';
import { can, changeMode } from '@argiva/domain';
import { Button } from '@argiva/ui';
import { useMemo } from 'react';
import { PricesScreen, type PricesPart } from '../../../../modules/prices/screen';
import { ProductLink } from '../../../../modules/products/nav';
import styles from '../../admin.module.css';
import type { PhotoUrls } from './photo-urls';
import type { PracticeHost } from './practice-host';
import { practicePriceDesk } from './practice-price-desk';
import type { PracticeProducts } from './types';

export function PracticePrices({
  state,
  part,
  host,
  urls,
  lookId,
  onSilver,
  onBack,
}: {
  state: PracticeProducts;
  part: PricesPart;
  host: PracticeHost;
  urls: PhotoUrls;
  lookId: ThemeId;
  /** Goes to the practice silver rate and settings. */
  onSilver: () => void;
  /** Where Back goes when the tab has nothing behind it: it stays in practice. */
  onBack: () => void;
}) {
  const { userId, role, apply, read } = host;
  const desk = useMemo(() => practicePriceDesk({ userId, role, apply, read, urls }), [userId, role, apply, read, urls]);
  if (!can(role, 'products.price') || changeMode(role) === 'none') {
    return <p>Only the Owner and Managers publish prices. A Catalog Editor does not see this screen.</p>;
  }
  const shopCategories = state.categories.map(({ id, name }) => ({ id, name }));

  return (
    <>
      <p>
        {changeMode(role) === 'apply'
          ? 'Prices you publish here apply at once.'
          : 'Prices you publish here are sent to the Owner for approval. Nothing changes until the Owner approves them.'}
      </p>
      <p>
        Practice prices follow the practice silver rate, charges, rounding and GST. Change the practice rate under Rate change, or change
        charges and settings under Silver and settings.
      </p>
      <div className={styles.actions}>
        <Button variant="outline" onClick={onSilver}>
          Open Silver and settings
        </Button>
      </div>
      <PricesScreen desk={desk} content={part === 'offers' ? { part } : { part, shopCategories, lookId }} link={ProductLink} fallback={onBack} />
    </>
  );
}
