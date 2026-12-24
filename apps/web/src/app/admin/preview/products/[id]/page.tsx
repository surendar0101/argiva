import { Refused } from '../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../server/admin/open-admin';
import { previewMetadata } from './metadata';
import { openPreview, type PreviewProps } from './open';

export const metadata = previewMetadata;

/** The band page, which holds the shop page in a frame. Its band and tools are not built yet. */
export default async function PreviewBandPage(props: PreviewProps) {
  const page = await openAdminPage('products.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const opened = await openPreview(page.viewer, props);
  if (!opened.ok) return opened.screen;
  const src = `/admin/preview/products/${encodeURIComponent(opened.id)}/frame${opened.waiting ? '?waiting=1' : ''}`;
  return (
    <main>
      <h1>Preview</h1>
      {/* No new windows, forms or leaving this page. The scripts and this site's signed-in photos need both. */}
      <iframe src={src} title="The shop page in this preview" width="100%" height="700" sandbox="allow-scripts allow-same-origin" />
    </main>
  );
}
