'use client';

import type { ReactNode } from 'react';
import { CartContext, type CartContextValue } from './cart-context';

const nothing = () => {};
const PREVIEW_BAG: CartContextValue = {
  items: [],
  addItem: nothing,
  removeItem: nothing,
  updateQuantity: nothing,
  clearCart: nothing,
  totalPaise: 0,
  totalCount: 0,
  addedCount: 0,
  isDrawerOpen: false,
  openDrawer: nothing,
  closeDrawer: nothing,
  inPreview: true,
};

/** An empty bag that stays empty, for a preview. The person's own bag is neither read nor written. */
export function PreviewCartProvider({ children }: { children: ReactNode }) {
  return <CartContext.Provider value={PREVIEW_BAG}>{children}</CartContext.Provider>;
}
