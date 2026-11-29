export type AdminRole = 'owner' | 'manager' | 'catalog_editor';

export type AdminAction =
  | 'pricing.view'
  | 'pricing.edit'
  | 'pricing.approve'
  | 'settings.edit'
  | 'staff.manage'
  | 'audit.view';

export type ChangeMode = 'apply' | 'request' | 'none';

// Map (not a plain object) so keys such as "toString" or "__proto__" never
// resolve through the prototype chain. Anything absent is denied.
const PERMISSIONS: ReadonlyMap<AdminRole, ReadonlySet<AdminAction>> = new Map<
  AdminRole,
  ReadonlySet<AdminAction>
>([
  [
    'owner',
    new Set<AdminAction>([
      'pricing.view',
      'pricing.edit',
      'pricing.approve',
      'settings.edit',
      'staff.manage',
      'audit.view',
    ]),
  ],
  ['manager', new Set<AdminAction>(['pricing.view', 'pricing.edit', 'audit.view'])],
  ['catalog_editor', new Set<AdminAction>(['pricing.view'])],
]);

const CHANGE_MODES: ReadonlyMap<AdminRole, ChangeMode> = new Map<AdminRole, ChangeMode>([
  ['owner', 'apply'],
  ['manager', 'request'],
]);

export function can(role: string, action: AdminAction): boolean {
  const allowed = PERMISSIONS.get(role as AdminRole);
  return allowed !== undefined && allowed.has(action);
}

export function changeMode(role: string): ChangeMode {
  return CHANGE_MODES.get(role as AdminRole) ?? 'none';
}
