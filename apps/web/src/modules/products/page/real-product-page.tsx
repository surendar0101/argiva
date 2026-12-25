'use client';

import { useMemo } from 'react';
import { realDesk } from '../desk';
import type { Viewer } from '../../../server/auth/guard';
import { ProductPage, type ProductPageProps } from './product-page';

/** The product page filled with the server. */
export function RealProductPage({ viewer, ...page }: Omit<ProductPageProps, 'desk'> & { viewer: { id: string; role: Viewer['role'] } }) {
  // Built again when the Owner changes this person's role, so the buttons say what the server will do.
  const { id, role } = viewer;
  const desk = useMemo(() => realDesk({ id, role }), [id, role]);
  return <ProductPage desk={desk} {...page} />;
}
