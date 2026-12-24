'use client';

/**
 * A practice product's preview: the real preview screen, with the shop's own product parts in its
 * frame, both reading the practice kept on this device. Photos are read from the tab that opened the
 * preview, the only place that holds them. Nothing is asked of the server.
 */
import { useCallback, useEffect, useState } from 'react';
import { ProductDetailClient } from '../../../product/product-detail-client';
import { ProductGallery } from '../../../product/product-gallery';
import page from '../../../product/product-page-view.module.css';
import type { CheckAnswer } from '../../../../modules/products/preview/facts';
import { InAList } from '../../../../modules/products/preview/in-a-list';
import { PreviewProvider } from '../../../../modules/products/preview/preview-provider';
import { PreviewScreen } from '../../../../modules/products/preview/preview-screen';
import { useHydrated } from '../../use-hydrated';
import { useCleared } from '../use-cleared';
import { hrefOf, type PhotoWindow } from './practice-nav';
import { practiceFacts, practiceShop } from './practice-shop';
import { loadProducts, PRODUCTS_KEY } from './store';
import { deviceStorage } from '../practice-store';
import type { TryAs } from './types';

const read = () => loadProducts(deviceStorage()).state;
const address = (id: string) => `/admin/playground/preview/products/${encodeURIComponent(id)}`;
const Ended = () => <p role="alert">Practice has ended. Close this tab.</p>;
const Gone = () => <p role="alert">This practice product is not here any more.</p>;

export function PracticePreview({ id, role }: { id: string; role: TryAs }) {
  return useHydrated() ? <Screen id={id} role={role} /> : null;
}

function Screen({ id, role }: { id: string; role: TryAs }) {
  const { cleared, check } = useCleared();
  const [first] = useState(() => practiceFacts(read(), id, role));
  const look = useCallback((): Promise<CheckAnswer> => {
    const facts = check() ? null : practiceFacts(read(), id, role);
    return Promise.resolve(facts ? { status: 'ok', facts } : { status: 'not_found' });
  }, [id, role, check]);
  if (cleared) return <Ended />;
  if (!first) return <Gone />;
  return (
    <PreviewScreen
      practice
      first={first}
      initial={{ view: 'page', waiting: false }}
      check={look}
      productHref={hrefOf(`/admin/products/${encodeURIComponent(id)}`)}
      frameSrc={(view, waiting) => {
        const query = new URLSearchParams({ ...(view === 'list' ? { view } : {}), ...(waiting ? { waiting: '1' } : {}) }).toString();
        return `${address(id)}/frame${query ? `?${query}` : ''}`;
      }}
    />
  );
}

/** The pictures of the practice tab that opened this preview, if it is still open. */
function openerPhotos() {
  try {
    return (window.parent.opener as PhotoWindow | null)?.argivaPracticePhotos;
  } catch {
    return undefined;
  }
}

export function PracticePreviewFrame(props: { id: string; role: TryAs; view: 'page' | 'list'; waiting: boolean }) {
  return useHydrated() ? <Shop {...props} /> : null;
}

function Shop({ id, role, view, waiting }: { id: string; role: TryAs; view: 'page' | 'list'; waiting: boolean }) {
  const { cleared, check } = useCleared();
  const [state, setState] = useState(read);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === PRODUCTS_KEY && !check()) setState(read());
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [check]);
  const product = practiceShop(state, id, { waiting, role, urls: openerPhotos() });
  if (cleared) return <Ended />;
  if (!product) return <Gone />;
  return (
    <PreviewProvider>
      {view === 'list' ? (
        <InAList product={product} related={[]} collectionName={product.categoryName} />
      ) : (
        <main className={page.page}>
          <ProductDetailClient product={product} gallery={<ProductGallery name={product.name} photos={product.photos} />} />
        </main>
      )}
    </PreviewProvider>
  );
}
