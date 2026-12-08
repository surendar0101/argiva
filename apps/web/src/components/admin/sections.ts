import { can, type AdminAction } from '@argiva/domain';

export interface AdminSection {
  id: string;
  label: string;
  href: string;
  /** Who sees it in the menu: roles that may do this. The page checks again on the server. */
  action: AdminAction;
}

/**
 * The admin menu, in order. Only sections that exist are listed. Adding a screen: one entry here
 * (with the same action its page asks for), and pass its id as `current` to `AdminShell`.
 */
export const ADMIN_SECTIONS = [
  { id: 'home', label: 'Home', href: '/admin', action: 'pricing.view' },
  { id: 'products', label: 'Products', href: '/admin/products', action: 'products.view' },
  { id: 'lists', label: 'Lists', href: '/admin/lists', action: 'lists.manage' },
  { id: 'categories', label: 'Categories', href: '/admin/categories', action: 'pricing.view' },
  // Practice changes nothing, so anyone who may look at prices may use it.
  { id: 'playground', label: 'Playground', href: '/admin/playground', action: 'pricing.view' },
  { id: 'settings', label: 'Settings', href: '/admin/settings', action: 'settings.edit' },
  { id: 'staff', label: 'Staff', href: '/admin/staff', action: 'staff.manage' },
  { id: 'help', label: 'Help', href: '/admin/help', action: 'pricing.view' },
] as const satisfies readonly AdminSection[];

export type AdminSectionId = (typeof ADMIN_SECTIONS)[number]['id'];

export const sectionsFor = (role: string) => ADMIN_SECTIONS.filter((section) => can(role, section.action));
