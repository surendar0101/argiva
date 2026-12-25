'use client';

/**
 * "Back to products", for a product's screens. It leads to the list as it was left: the same search,
 * chip, sort and filters, rows and place. With nothing kept, and in the server's drawing, it is the
 * plain list.
 */
import { ProductLink } from '../nav';
import { useSyncExternalStore } from 'react';
import { LinkPending } from '../../../components/admin/frame/waiting';
import { comeBack, ownerOf, returnAddress } from './memory';
import { PATH } from './query';

const never = () => () => {};

export function BackToProducts({ viewer }: { viewer: { id: string; role: string } }) {
  const address = useSyncExternalStore(never, () => returnAddress(ownerOf(viewer)), () => null);
  return (
    <ProductLink
      href={address ?? PATH}
      // The list puts its own place back.
      scroll={!address}
      // Opened in another tab, this one is not going anywhere.
      onClick={(event) => !(event.metaKey || event.ctrlKey || event.shiftKey) && comeBack()}
    >
      Back to products
      <LinkPending />
    </ProductLink>
  );
}
