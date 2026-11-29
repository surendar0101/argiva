import { AdminShell } from '../../../components/admin/admin-shell';
import { Playground, type RealCategories } from '../../../components/admin/playground/playground';
import { Refused } from '../../../components/admin/refused';
import { listCategories } from '../../../server/admin/categories';
import { openAdminPage } from '../../../server/admin/open-admin';

export const metadata = { title: 'Playground (practice)' };

/**
 * Practice. The only thing read from the server is the list of categories that can be copied in,
 * behind the same check as the Categories screen. The playground itself sends nothing back.
 */
export default async function PlaygroundPage() {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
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
    <AdminShell viewer={page.viewer} current="playground" title="Playground (practice)" quiet>
      <Playground userId={page.viewer.id} real={real} />
    </AdminShell>
  );
}
