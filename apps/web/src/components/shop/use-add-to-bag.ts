'use client';

import { canAdd, type ShopOption } from '@argiva/domain';
import { useCart } from '../cart/cart-context';
import { useToast } from './toast';

/** What a shopper is told after adding, and whether the bag changed. One rule for the list's + and the product page. */
export function useAddToBag(product: { slug: string; name: string; imageUrl: string }) {
  const { items, addItem, inPreview } = useCart();
  const { say } = useToast();
  return (option: ShopOption) => {
    if (!canAdd(option)) return;
    if (inPreview) {
      say('Preview only. Nothing is added to a bag.');
      return;
    }
    const inBag = items.find((item) => item.variantId === option.id)?.quantity ?? 0;
    if (inBag >= option.maxQuantity) {
      say(
        option.maxQuantity === 1
          ? `${product.name} is already in your bag`
          : `All ${option.maxQuantity} of ${product.name} are already in your bag`,
      );
      return;
    }
    addItem({
      variantId: option.id,
      productName: product.name,
      variantName: option.label,
      pricePaise: option.pricePaise as number,
      quantity: 1,
      imageUrl: product.imageUrl,
      maxQuantity: option.maxQuantity,
    });
    say(`${product.name} added to your bag`);
  };
}
