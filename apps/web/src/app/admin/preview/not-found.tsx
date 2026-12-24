import { ClosePreview } from '../../../modules/products/preview/band';

export default function PreviewNotFound() {
  return (
    <main style={{ padding: '24px 16px' }}>
      <p>This product can’t be found.</p>
      <ClosePreview href="/admin/products" />
    </main>
  );
}
