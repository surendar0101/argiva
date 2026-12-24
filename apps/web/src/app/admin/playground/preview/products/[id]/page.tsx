import { PracticePreview } from '../../../../../../components/admin/playground/products/practice-preview';
import { previewRole } from '../../../../../../components/admin/playground/products/preview-role';
import { Refused } from '../../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../../server/admin/open-admin';

export const metadata = { title: 'Practice preview' };

/** A practice product's preview. The server only checks the person: the product is on their device. */
export default async function PracticePreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ role?: string | string[] }>;
}) {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  return <PracticePreview id={(await params).id} role={previewRole((await searchParams).role, page.viewer.role)} />;
}
