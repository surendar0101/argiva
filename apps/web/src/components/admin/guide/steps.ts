/** The getting-started steps, limited to what each role may do. */
import { can, changeMode, type AdminAction } from '@argiva/domain';
import { MAX_PHOTOS } from '../../../lib/photo-files';
import type { GuideData } from '../../../server/admin/guide';

export interface GuideStep {
  id: 'category' | 'rounding' | 'playground' | 'practice-products' | 'first-product' | 'change-prices' | 'photos' | 'publish';
  title: string;
  text: string;
  href: string;
  linkLabel: string;
  /** `device…`: only this device knows, because Practice sends nothing to the server. */
  done: boolean | 'device' | 'device-products';
}

export function guideSteps({ role, categoryDone, roundingDone, productDone, photoDone, publishDone }: GuideData): GuideStep[] {
  const asks = changeMode(role) === 'request';
  const pricing = !can(role, 'products.price')
    ? 'The Owner or a Manager sets the price.'
    : asks
      ? 'Then send its price to the Owner to approve.'
      : 'Then set its price.';
  const steps: (GuideStep & { needs: AdminAction })[] = [
    {
      id: 'category',
      needs: 'pricing.edit',
      title: asks ? 'Ask for a silver category' : 'Create a silver category',
      text: asks
        ? 'Add a kind of silver with its rate per gram and usual charges. It is sent to the Owner to approve.'
        : 'Add a kind of silver with its rate per gram and usual charges.',
      href: '/admin/categories/new',
      linkLabel: asks ? 'Ask for a category' : 'Add a category',
      done: categoryDone === true,
    },
    {
      id: 'rounding',
      needs: 'settings.edit',
      title: 'Set rounding',
      text: 'Choose how prices are rounded, then save the settings.',
      href: '/admin/settings',
      linkLabel: 'Open settings',
      done: roundingDone === true,
    },
    {
      id: 'playground',
      needs: 'pricing.view',
      title: 'Try Practice',
      text: 'Practise with made-up prices; nothing there changes the shop. This is ticked on this device once you change something there.',
      href: '/admin/playground',
      linkLabel: 'Open Practice',
      done: 'device',
    },
    {
      id: 'practice-products',
      needs: 'products.view',
      title: 'Try products in Practice',
      text: 'The same screens as the shop, with made-up products: add one, stock it, preview and publish it. Photos you add there stay on your device. This is ticked on this device once you change something there.',
      href: '/admin/playground?tab=products',
      linkLabel: 'Practise with products',
      done: 'device-products',
    },
    {
      id: 'first-product',
      needs: 'products.edit',
      title: 'Add your first product',
      text: `Add product opens one sheet for photos, name, silver, sizes and stock. ${pricing} Words then save by themselves on its page.`,
      href: '/admin/products/new',
      linkLabel: 'Add a product',
      done: productDone === true,
    },
    {
      id: 'change-prices',
      needs: 'products.price',
      title: 'Change prices after a rate change',
      text: `Saving a new silver rate or charge changes no saved price. Review the prices that no longer match, tick them and publish${
        asks ? '; they go to the Owner to approve' : ''
      }. Try it in Practice first. This is ticked on this device once you change a product there.`,
      href: '/admin/prices',
      linkLabel: 'Open Prices',
      done: 'device-products',
    },
    {
      id: 'photos',
      needs: 'products.edit',
      title: 'Add photos to a product',
      text: can(role, 'products.manage')
        ? `Under Photos on a product’s page, add up to ${MAX_PHOTOS} photos and describe each. The first is the main one. Photos stay private until the product is published.`
        : `Under Photos on a draft product’s page, add up to ${MAX_PHOTOS} photos and describe each. The first is the main one. Photos stay private until the product is published, and once the product is published only the Owner or a Manager can change them.`,
      href: '/admin/products',
      linkLabel: 'Open products',
      done: photoDone === true,
    },
    {
      id: 'publish',
      needs: 'products.manage',
      title: 'Publish a product',
      text: 'Press Preview to see it as a customer would. At the foot of its page, once nothing is missing, press Publish. It then appears in the shop. Undo is offered for a few seconds.',
      href: '/admin/products',
      linkLabel: 'Open products',
      done: publishDone === true,
    },
  ];
  return steps.filter((step) => can(role, step.needs));
}
