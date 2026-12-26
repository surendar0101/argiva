import { getConfig } from '@argiva/config';
import { PageHeader } from '../../../../components/admin/frame/page-header';
import { Playground, type RealCategories } from '../../../../components/admin/playground/playground';
import { Refused } from '../../../../components/admin/refused';
import { listCategories } from '../../../../server/admin/categories';
import { openAdminPage } from '../../../../server/admin/open-admin';

export const metadata = { title: 'Practice' };

/**
 * Practice. The only thing read from the server is the list of categories that can be copied in,
 * behind the same check as the Categories screen. The playground itself sends nothing back.
 */
export default async function PlaygroundPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; view?: string | string[] }> }) {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { tab, view } = await searchParams;
  const result = await listCategories(page.viewer);
  const real: RealCategories = result.ok
    ? {
        ok: true,
        categories: result.categories.map(({ id, name, ratePaisePerGram, lines, active }) => ({
          id,
          name,
          ratePaisePerGram,
          lines,
          active,
        })),
      }
    : { ok: false };

  return (
    <>
      <PageHeader title="Practice" />
      <Playground
        userId={page.viewer.id}
        real={real}
        role={page.viewer.role}
        lookId={getConfig().shopLookId}
        tab={tab === 'products' ? 'products' : 'prices'}
        {...(tab === 'products' && view === 'prices' ? { view: 'prices' as const } : {})}
      />
    </>
  );
}
