import { getConfig } from '@argiva/config';
import { PracticePreviewFrame } from '../../../../../../../components/admin/playground/products/practice-preview';
import { previewRole } from '../../../../../../../components/admin/playground/products/preview-role';
import { ShopLook } from '../../../../../../../components/layout/shop-look';
import { MESSAGES } from '../../../../../../../lib/refusal-messages';
import { openAdminPage } from '../../../../../../../server/admin/open-admin';

export const metadata = { title: 'Practice preview' };

/** The shop's product parts inside the practice preview's frame. */
export default async function PracticePreviewFramePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ role?: string | string[]; view?: string | string[]; waiting?: string | string[] }>;
}) {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <p role="alert">{MESSAGES.forbidden}</p>;
  const [{ id }, asked] = await Promise.all([params, searchParams]);
  return (
    <ShopLook lookId={getConfig().shopLookId}>
      <PracticePreviewFrame id={id} role={previewRole(asked.role, page.viewer.role)} view={asked.view === 'list' ? 'list' : 'page'} waiting={asked.waiting === '1'} />
    </ShopLook>
  );
}
