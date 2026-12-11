import { AdminShell } from '../../../components/admin/admin-shell';
import { SettingsForm } from '../../../components/admin/pricing/settings-form';
import { Refused } from '../../../components/admin/refused';
import { WhatsappForm } from '../../../components/admin/whatsapp-form';
import { openAdminPage } from '../../../server/admin/open-admin';
import { getPricingSettings } from '../../../server/admin/settings';
import { getShopSettings } from '../../../server/shop-settings';
import { saveSettingsAction, saveWhatsappAction } from './actions';

export const metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const page = await openAdminPage('settings.edit');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  // Reads without a permission check of its own: only after the one above. A failure shows the admin error screen.
  const [settings, shop] = await Promise.all([getPricingSettings(), getShopSettings()]);

  return (
    <AdminShell viewer={page.viewer} current="settings" title="Settings">
      <p>How prices are rounded, and whether GST is added. Saving applies at once. It does not change any price in the shop yet.</p>
      <SettingsForm action={saveSettingsAction} initial={settings} />
      <WhatsappForm
        action={saveWhatsappAction}
        initial={{ enabled: shop.whatsappEnabled, number: shop.whatsappNumber ? `+${shop.whatsappNumber}` : '', version: shop.version }}
      />
    </AdminShell>
  );
}
