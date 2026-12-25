'use client';

import page from '../../../modules/products/page/page.module.css';
import { ClosePreview } from '../../../modules/products/preview/band';

export default function PreviewError({ retry }: { retry: () => void }) {
  return (
    <main style={{ padding: '24px 16px' }} role="alert">
      <p>Could not load the preview.</p>
      <button type="button" className={page.button} onClick={() => retry()}>
        Try again
      </button>{' '}
      <ClosePreview href="/admin/products" />
    </main>
  );
}
