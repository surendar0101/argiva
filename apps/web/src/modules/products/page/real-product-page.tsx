'use client';

import { useState } from 'react';
import { realDesk } from '../desk';
import type { Viewer } from '../../../server/auth/guard';
import { ProductPage, type ProductPageProps } from './product-page';

/** The product page filled with the server. */
export function RealProductPage({ viewer, ...page }: Omit<ProductPageProps, 'desk'> & { viewer: { id: string; role: Viewer['role'] } }) {
  const [desk] = useState(() => realDesk(viewer));
  return <ProductPage desk={desk} {...page} />;
}
