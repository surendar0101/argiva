import { redirect } from 'next/navigation';
import { Refused } from '../../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../../server/admin/open-admin';

export const metadata = { title: 'Sizes and pieces' };

/** The old step's address, kept for saved links: it is a section of the product page now. */
export default async function SizesPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await openAdminPage('products.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  redirect(`/admin/products/${encodeURIComponent((await params).id)}#section-sizes`);
}
