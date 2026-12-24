'use client';

import type { ReactNode } from 'react';
import { createContext, useContext, useState, useSyncExternalStore } from 'react';

export interface CartItem {
  /** The id of the option chosen: `size:<id>` or `piece:<id>`. Bags saved earlier hold old product ids. */
  variantId: string;
  productName: string;
  variantName: string;
  pricePaise: number;
  quantity: number;
  imageUrl: string;
  /** How many can be added; a piece is 1. Absent in bags saved earlier. */
  maxQuantity?: number;
}

interface CartContextValue {
  items: CartItem[];
  addItem: (item: CartItem) => void;
  removeItem: (variantId: string) => void;
  updateQuantity: (variantId: string, quantity: number) => void;
  clearCart: () => void;
  totalPaise: number;
  totalCount: number;
  /** Goes up each time something is added; 0 until then. The header's bell swings on it, not on the saved bag loading. */
  addedCount: number;
  isDrawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  /** A preview of the shop: nothing is kept, and adding says so. */
  inPreview?: boolean;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

const STORAGE_KEY = 'argiva-cart';
const EMPTY_CART: CartItem[] = [];
const cartListeners = new Set<() => void>();

let cartItems: CartItem[] = EMPTY_CART;
let storedCart: string | null | undefined;
let storageUnavailable = false;
let storageWarningLogged = false;

function isCartItem(value: unknown): value is CartItem {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'variantId' in value &&
    typeof value.variantId === 'string' &&
    value.variantId.length > 0 &&
    'productName' in value &&
    typeof value.productName === 'string' &&
    value.productName.length > 0 &&
    'variantName' in value &&
    typeof value.variantName === 'string' &&
    value.variantName.length > 0 &&
    'pricePaise' in value &&
    typeof value.pricePaise === 'number' &&
    Number.isSafeInteger(value.pricePaise) &&
    value.pricePaise >= 0 &&
    'quantity' in value &&
    typeof value.quantity === 'number' &&
    Number.isSafeInteger(value.quantity) &&
    value.quantity > 0 &&
    Number.isSafeInteger(value.pricePaise * value.quantity) &&
    'imageUrl' in value &&
    typeof value.imageUrl === 'string'
  );
}

const capped = (quantity: number, maxQuantity: number | undefined): number =>
  maxQuantity === undefined ? quantity : Math.min(quantity, maxQuantity);

/** A saved quantity above its saved limit is brought down to it. */
function withReadableLimit(item: CartItem): CartItem {
  const { maxQuantity, ...rest } = item;
  if (!Number.isSafeInteger(maxQuantity) || (maxQuantity as number) < 1) return rest;
  return { ...item, quantity: capped(item.quantity, maxQuantity) };
}

function parseCart(serialized: string | null): CartItem[] {
  if (!serialized) return EMPTY_CART;

  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized) as unknown;
  } catch (error) {
    console.warn('Malformed saved cart data was ignored.', error);
    return EMPTY_CART;
  }

  if (!Array.isArray(parsed)) {
    console.warn('Saved cart data was ignored because it is not an array.');
    return EMPTY_CART;
  }

  const validItems = parsed.filter(isCartItem).map(withReadableLimit);
  if (validItems.length !== parsed.length) {
    console.warn('Malformed saved cart entries were ignored.');
  }
  return validItems;
}

function warnStorageFailure(error: unknown): void {
  if (storageWarningLogged) return;
  storageWarningLogged = true;
  console.warn('Cart persistence is unavailable; changes will not survive reloads.', error);
}

function getCartSnapshot(): CartItem[] {
  if (typeof window === 'undefined') return EMPTY_CART;
  if (storageUnavailable) return cartItems;

  try {
    const serialized = window.localStorage.getItem(STORAGE_KEY);
    if (serialized !== storedCart) {
      cartItems = parseCart(serialized);
      storedCart = serialized;
    }
  } catch (error) {
    storageUnavailable = true;
    warnStorageFailure(error);
  }
  return cartItems;
}

function getServerCartSnapshot(): CartItem[] {
  return EMPTY_CART;
}

function subscribeToCart(listener: () => void): () => void {
  cartListeners.add(listener);
  return () => cartListeners.delete(listener);
}

function writeCart(items: CartItem[]): void {
  cartItems = items;
  if (typeof window !== 'undefined' && !storageUnavailable) {
    try {
      const serialized = JSON.stringify(items);
      window.localStorage.setItem(STORAGE_KEY, serialized);
      storedCart = serialized;
    } catch (error) {
      storageUnavailable = true;
      warnStorageFailure(error);
    }
  }
  cartListeners.forEach((listener) => listener());
}

function updateCart(update: (items: CartItem[]) => CartItem[]): void {
  writeCart(update(getCartSnapshot()));
}

const nothing = () => {};
const PREVIEW_BAG: CartContextValue = {
  items: EMPTY_CART,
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

export function CartProvider({ children }: { children: ReactNode }) {
  const items = useSyncExternalStore(subscribeToCart, getCartSnapshot, getServerCartSnapshot);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [addedCount, setAddedCount] = useState(0);

  const addItem = (item: CartItem) => {
    const countBefore = getCartSnapshot().reduce((sum, i) => sum + i.quantity, 0);
    updateCart((current) => {
      const existing = current.find((i) => i.variantId === item.variantId);
      if (existing) {
        const maxQuantity = item.maxQuantity ?? existing.maxQuantity;
        return current.map((i) =>
          i.variantId === item.variantId
            ? { ...i, ...item, ...(maxQuantity === undefined ? {} : { maxQuantity }), quantity: capped(i.quantity + item.quantity, maxQuantity) }
            : i,
        );
      }
      return [...current, { ...item, quantity: capped(item.quantity, item.maxQuantity) }];
    });
    // Only a real change counts, so a capped add (already at its limit) does not swing the bell.
    if (getCartSnapshot().reduce((sum, i) => sum + i.quantity, 0) > countBefore) setAddedCount((count) => count + 1);
  };

  const removeItem = (variantId: string) => {
    updateCart((current) => current.filter((i) => i.variantId !== variantId));
  };

  const updateQuantity = (variantId: string, quantity: number) => {
    if (quantity <= 0) {
      removeItem(variantId);
      return;
    }
    updateCart((current) =>
      current.map((i) => (i.variantId === variantId ? { ...i, quantity: capped(quantity, i.maxQuantity) } : i)),
    );
  };

  const clearCart = () => {
    updateCart(() => EMPTY_CART);
  };

  const openDrawer = () => setIsDrawerOpen(true);
  const closeDrawer = () => setIsDrawerOpen(false);

  const totalPaise = items.reduce((sum, item) => sum + item.pricePaise * item.quantity, 0);
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        addItem,
        removeItem,
        updateQuantity,
        clearCart,
        totalPaise,
        totalCount,
        addedCount,
        isDrawerOpen,
        openDrawer,
        closeDrawer,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within CartProvider');
  }
  return context;
}
