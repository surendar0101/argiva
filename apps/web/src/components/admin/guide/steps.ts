/** The getting-started steps, limited to what each role may do. */
import { can, changeMode, type AdminAction } from '@argiva/domain';
import type { GuideData } from '../../../server/admin/guide';

export interface GuideStep {
  id: 'category' | 'rounding' | 'playground' | 'practice-products' | 'first-product';
  title: string;
  text: string;
  href: string;
  linkLabel: string;
  /** `device…`: only this device knows, because the playground sends nothing to the server. */
  done: boolean | 'device' | 'device-products';
}

export function guideSteps({ role, categoryDone, roundingDone, productDone }: GuideData): GuideStep[] {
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
      title: 'Try the playground',
      text: 'Practise with made-up prices; nothing there changes the shop. This is ticked on this device once you change something there.',
      href: '/admin/playground',
      linkLabel: 'Open the playground',
      done: 'device',
    },
    {
      id: 'practice-products',
      needs: 'products.view',
      title: 'Try products in the playground',
      text: 'Enter and stock made-up products before doing it for real. This is ticked on this device once you change something there.',
      href: '/admin/playground?tab=products',
      linkLabel: 'Practise with products',
      done: 'device-products',
    },
    {
      id: 'first-product',
      needs: 'products.edit',
      title: 'Add your first product',
      text: `Enter its details, sizes and stock. ${pricing}`,
      href: '/admin/products/new',
      linkLabel: 'Add a product',
      done: productDone === true,
    },
  ];
  return steps.filter((step) => can(role, step.needs));
}
