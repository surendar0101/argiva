import { can, type AdminAction } from '@argiva/domain';
import type { IconName } from './icons';

export interface AdminModule {
  id: string;
  label: string;
  icon: IconName;
  href: string;
  /** Who sees it in the menu: roles that may do this. The page asks for the same action on the server. */
  action: AdminAction;
  group: 'main' | 'setup' | 'records' | 'foot';
  bottomBar?: true;
}

/** The admin menu, in order. Only screens that exist are listed; modules.test.ts holds each to its page. */
export const ADMIN_MODULES: readonly AdminModule[] = [
  { id: 'today', label: 'Today', icon: 'today', href: '/admin', action: 'pricing.view', group: 'main', bottomBar: true },
  { id: 'products', label: 'Products', icon: 'products', href: '/admin/products', action: 'products.view', group: 'main', bottomBar: true },
  { id: 'prices', label: 'Prices', icon: 'prices', href: '/admin/prices', action: 'products.price', group: 'main', bottomBar: true },
  { id: 'categories', label: 'Categories', icon: 'categories', href: '/admin/categories', action: 'pricing.view', group: 'setup' },
  { id: 'lists', label: 'Size lists and tags', icon: 'lists', href: '/admin/lists', action: 'lists.manage', group: 'setup' },
  { id: 'settings', label: 'Settings', icon: 'settings', href: '/admin/settings', action: 'settings.edit', group: 'setup' },
  { id: 'people', label: 'People', icon: 'people', href: '/admin/staff', action: 'staff.manage', group: 'records' },
  { id: 'history', label: 'History', icon: 'history', href: '/admin/history', action: 'audit.view', group: 'records' },
  { id: 'practice', label: 'Practice', icon: 'practice', href: '/admin/playground', action: 'pricing.view', group: 'foot' },
  { id: 'help', label: 'Help', icon: 'help', href: '/admin/help', action: 'pricing.view', group: 'foot' },
];

const GROUPS = ['main', 'setup', 'records', 'foot'] as const;

/** What a role sees: the phone's bottom bar, everything else by group, and whether "Add" is offered. */
export function menuFor(role: string) {
  const allowed = ADMIN_MODULES.filter((module) => can(role, module.action));
  const rest = allowed.filter((module) => !module.bottomBar);
  return {
    bottom: allowed.filter((module) => module.bottomBar),
    more: GROUPS.map((group) => ({ group, items: rest.filter((module) => module.group === group) })).filter(
      (group) => group.items.length > 0,
    ),
    canAdd: can(role, 'products.edit'),
  };
}

/** The id of the module an address belongs to: the longest match. "/admin" matches only itself. */
export function currentModule(pathname: string): string | null {
  const address = pathname.replace(/\/$/, '');
  const matches = ADMIN_MODULES.filter(
    ({ href }) => address === href || (href !== '/admin' && address.startsWith(`${href}/`)),
  );
  return matches.sort((a, b) => b.href.length - a.href.length)[0]?.id ?? null;
}
