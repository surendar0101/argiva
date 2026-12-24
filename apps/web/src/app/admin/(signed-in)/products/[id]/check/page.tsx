import { redirect } from 'next/navigation';
import { Refused } from '../../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../../server/admin/open-admin';

export const metadata = { title: 'Check and publish' };

/** Checking and publishing are the bar at the foot of the product page: old links lead there. */
export default async function CheckPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await openAdminPage('products.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { id } = await params;
  redirect(`/admin/products/${encodeURIComponent(id)}#section-publish`);
}
