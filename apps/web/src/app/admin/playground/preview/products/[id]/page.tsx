import { PracticePreview } from '../../../../../../components/admin/playground/products/practice-preview';
import { Refused } from '../../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../../server/admin/open-admin';

export const metadata = { title: 'Practice preview' };

/** A practice product's preview. The server only checks the person: the product is on their device. */
export default async function PracticePreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  return <PracticePreview id={(await params).id} role={page.viewer.role} />;
}
