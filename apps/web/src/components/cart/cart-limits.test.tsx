import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, test } from 'vitest';
import { CartProvider, useCart, type CartItem } from './cart-context';

// Its own file: the other cart tests leave the module's saved-bag state unavailable.

describe('CartContext with limits', () => {
  beforeEach(() => localStorage.clear());

  const wrapper = ({ children }: { children: ReactNode }) => <CartProvider>{children}</CartProvider>;
  const piece = {
    variantId: 'piece:1',
    productName: 'Anklet',
    variantName: 'Free size, 12 g',
    pricePaise: 150000,
    quantity: 1,
    imageUrl: '',
    maxQuantity: 1,
  };

  test('adding the same piece twice leaves quantity 1', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.addItem(piece));
    act(() => result.current.addItem(piece));
    expect(result.current.items).toMatchObject([{ variantId: 'piece:1', quantity: 1 }]);
    expect(result.current.totalCount).toBe(1);
  });

  test('adding stops at the number available', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    const size = { ...piece, variantId: 'size:1', maxQuantity: 3 };
    act(() => result.current.addItem({ ...size, quantity: 2 }));
    act(() => result.current.addItem({ ...size, quantity: 2 }));
    expect(result.current.items).toMatchObject([{ quantity: 3 }]);
  });

  test('adding an option already in the bag takes the new price, name, photo and limit, and adds up the quantity', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    const size = { ...piece, variantId: 'size:1', maxQuantity: 3 };
    act(() => result.current.addItem({ ...size, quantity: 1 }));
    act(() =>
      result.current.addItem({ ...size, productName: 'New name', variantName: 'New size', pricePaise: 99900, imageUrl: '/new.jpg', maxQuantity: 5, quantity: 2 }),
    );
    expect(result.current.items).toMatchObject([
      { variantId: 'size:1', productName: 'New name', variantName: 'New size', pricePaise: 99900, imageUrl: '/new.jpg', maxQuantity: 5, quantity: 3 },
    ]);
  });

  test('updateQuantity never passes maxQuantity', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.addItem({ ...piece, variantId: 'size:1', maxQuantity: 3 }));
    act(() => result.current.updateQuantity('size:1', 9));
    expect(result.current.items).toMatchObject([{ quantity: 3 }]);
    act(() => result.current.updateQuantity('size:1', 2));
    expect(result.current.items).toMatchObject([{ quantity: 2 }]);
  });

  test('items without a limit behave as before', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    const plain: CartItem = { ...piece };
    delete plain.maxQuantity;
    act(() => result.current.addItem(plain));
    act(() => result.current.updateQuantity('piece:1', 4));
    expect(result.current.items).toMatchObject([{ quantity: 4 }]);
  });

  test('a bag saved before the switch, with old-style ids, still loads', () => {
    localStorage.setItem(
      'argiva-cart',
      JSON.stringify([
        {
          variantId: '0b8f4c1e-5d2a-4a77-9d0b-1f6f8c0d1234',
          productName: 'Old chain',
          variantName: '20 inch Chain',
          pricePaise: 210825,
          quantity: 2,
          imageUrl: '',
        },
      ]),
    );
    const { result } = renderHook(() => useCart(), { wrapper });
    expect(result.current.items).toMatchObject([{ productName: 'Old chain', quantity: 2 }]);
    expect(result.current.totalPaise).toBe(421650);
    act(() => result.current.updateQuantity('0b8f4c1e-5d2a-4a77-9d0b-1f6f8c0d1234', 3));
    expect(result.current.totalCount).toBe(3);
  });

  test('keeps an item whose saved limit is not a whole number, without the limit', () => {
    localStorage.setItem('argiva-cart', JSON.stringify([{ ...piece, maxQuantity: 'many' }]));
    const { result } = renderHook(() => useCart(), { wrapper });
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0]).not.toHaveProperty('maxQuantity');
  });

  test('reduces a saved quantity above its saved limit to the limit on load', () => {
    localStorage.setItem('argiva-cart', JSON.stringify([{ ...piece, variantId: 'size:9', quantity: 5, maxQuantity: 2 }]));
    const { result } = renderHook(() => useCart(), { wrapper });
    expect(result.current.items).toMatchObject([{ variantId: 'size:9', quantity: 2, maxQuantity: 2 }]);
    expect(result.current.totalCount).toBe(2);
    expect(result.current.totalPaise).toBe(300000);
  });
});

describe('addedCount', () => {
  test('rises on a real add, not on one capped at its limit', () => {
    localStorage.clear();
    const wrapper = ({ children }: { children: ReactNode }) => <CartProvider>{children}</CartProvider>;
    const { result } = renderHook(() => useCart(), { wrapper });
    const item = { variantId: 'piece:cap', productName: 'Ring', variantName: 'One', pricePaise: 100, quantity: 1, imageUrl: '', maxQuantity: 1 };
    act(() => result.current.addItem(item));
    expect(result.current.addedCount).toBe(1);
    act(() => result.current.addItem(item));
    expect(result.current.addedCount).toBe(1);
  });
});
