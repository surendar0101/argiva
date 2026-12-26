'use client';

/** The list on the real page, with the server behind select mode. */
import type { ThemeId } from '@argiva/design-tokens';
import { useRouter } from 'next/navigation';
import { previewOffersAction, saveOffersAction } from '../../../app/admin/(signed-in)/prices/actions';
import { matchingIdsAction } from '../../../app/admin/(signed-in)/products/list-actions';
import { pickedKey } from '../../../lib/clear-price-work';
import { ListScreen, type ListScreenProps } from './list-screen';

export function RealList({ lookId, ...props }: Omit<ListScreenProps, 'bulk'> & { lookId: ThemeId }) {
  const router = useRouter();
  const person = props.viewer.id;
  return (
    <ListScreen
      {...props}
      bulk={{
        space: 'real',
        person,
        lookId,
        matching: matchingIdsAction,
        preview: (input) => previewOffersAction(input, person),
        save: (input) => saveOffersAction(input, person),
        changePrices: (productIds) => {
          try {
            // Change many reads this once and forgets it (modules/prices/many/use-many.ts).
            window.sessionStorage.setItem(pickedKey('real', person), JSON.stringify(productIds));
          } catch {
            return false;
          }
          router.push('/admin/prices?tab=many');
          return true;
        },
      }}
    />
  );
}
