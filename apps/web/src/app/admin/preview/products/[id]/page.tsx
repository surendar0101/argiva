import { Refused } from '../../../../../components/admin/refused';
import { factsOf } from '../../../../../modules/products/preview/facts';
import { RealPreviewScreen } from '../../../../../modules/products/preview/preview-screen';
import { openAdminPage } from '../../../../../server/admin/open-admin';
import { previewMetadata } from './metadata';
import { openPreview, type PreviewProps } from './open';

export const metadata = previewMetadata;

/** The band page, which holds the shop page in a frame. Only the band's facts go to the browser. */
export default async function PreviewBandPage(props: PreviewProps) {
  const page = await openAdminPage('products.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const opened = await openPreview(page.viewer, props);
  if (!opened.ok) return opened.screen;
  const { id, view, waiting, preview } = opened;
  return <RealPreviewScreen key={id} id={id} first={factsOf(preview)} initial={{ view, waiting }} />;
}
