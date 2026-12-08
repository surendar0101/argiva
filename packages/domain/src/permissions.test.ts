import { describe, expect, it } from 'vitest';
import { can, changeMode, type AdminAction, type AdminRole } from './permissions';

const ACTIONS: AdminAction[] = [
  'pricing.view',
  'pricing.edit',
  'pricing.approve',
  'settings.edit',
  'staff.manage',
  'audit.view',
  'products.view',
  'products.edit',
  'products.price',
  'products.manage',
  'stock.edit',
  'lists.manage',
];

const ALLOWED: Record<AdminRole, AdminAction[]> = {
  owner: [...ACTIONS],
  manager: [
    'pricing.view',
    'pricing.edit',
    'audit.view',
    'products.view',
    'products.edit',
    'products.price',
    'products.manage',
    'stock.edit',
    'lists.manage',
  ],
  catalog_editor: ['pricing.view', 'products.view', 'products.edit', 'stock.edit'],
};

const ROLES: AdminRole[] = ['owner', 'manager', 'catalog_editor'];

describe('permission matrix', () => {
  for (const role of ROLES) {
    for (const action of ACTIONS) {
      const expected = ALLOWED[role].includes(action);
      it(`${role} ${expected ? 'can' : 'cannot'} ${action}`, () => {
        expect(can(role, action)).toBe(expected);
      });
    }
  }

  it.each(['fulfilment', 'support'])('%s has no admin actions', (role) => {
    for (const action of ACTIONS) {
      expect(can(role, action)).toBe(false);
    }
  });

  it.each(['', 'Owner', ' owner', 'owner ', 'admin', 'toString', 'constructor', '__proto__', 'hasOwnProperty'])(
    'unknown role %j is refused every action',
    (role) => {
      for (const action of ACTIONS) {
        expect(can(role, action)).toBe(false);
      }
    },
  );

  it('refuses an unknown action string even for owner', () => {
    expect(can('owner', 'pricing.delete' as AdminAction)).toBe(false);
    expect(can('owner', 'toString' as AdminAction)).toBe(false);
  });

  it('changeMode: owner applies directly, manager requests, others get none', () => {
    expect(changeMode('owner')).toBe('apply');
    expect(changeMode('manager')).toBe('request');
    expect(changeMode('catalog_editor')).toBe('none');
    expect(changeMode('fulfilment')).toBe('none');
    expect(changeMode('support')).toBe('none');
  });

  it.each(['', 'Owner', 'toString', '__proto__', 'constructor'])(
    'changeMode refuses unknown role %j',
    (role) => {
      expect(changeMode(role)).toBe('none');
    },
  );
});
