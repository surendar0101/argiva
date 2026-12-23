import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADMIN_MODULES, currentModule, menuFor } from './modules';

const ids = (modules: { id: string }[]) => modules.map((module) => module.id);
const all = (role: string) => {
  const { bottom, more } = menuFor(role);
  return [...bottom, ...more.flatMap((group) => group.items)];
};

const APP = join(__dirname, '../../../app');
/** Every page file by the address it serves; route group folders such as "(signed-in)" are not part of it. */
const pages = new Map<string, string>(
  (readdirSync(APP, { recursive: true }) as string[])
    .map((file) => join(APP, file))
    .filter((file) => file.endsWith(`${sep}page.tsx`))
    .map((file) => {
      const folders = relative(APP, file).split(sep).slice(0, -1);
      return [`/${folders.filter((folder) => !/^\(.*\)$/.test(folder)).join('/')}`, file] as const;
    }),
);

describe('the module list', () => {
  it.each([
    ['owner', ['today', 'products', 'prices']],
    ['manager', ['today', 'products', 'prices']],
    ['catalog_editor', ['today', 'products']],
  ])('gives %s the right bottom bar, and lets them add', (role, bottom) => {
    expect(ids(menuFor(role).bottom)).toEqual(bottom);
    expect(menuFor(role).canAdd).toBe(true);
  });

  it('gives an Editor exactly these', () => {
    expect(all('catalog_editor').map((module) => module.label)).toEqual(['Today', 'Products', 'Categories', 'Practice', 'Help']);
  });

  it('groups what is not on the bottom bar, leaving out empty groups', () => {
    const groups = (role: string) => menuFor(role).more.map((group) => [group.group, ids(group.items)]);
    expect(groups('owner')).toEqual([
      ['setup', ['categories', 'lists', 'settings']],
      ['records', ['people', 'history']],
      ['foot', ['practice', 'help']],
    ]);
    expect(groups('catalog_editor')).toEqual([
      ['setup', ['categories']],
      ['foot', ['practice', 'help']],
    ]);
  });

  it('gives a Manager all of these', () => {
    expect(menuFor('manager').more.map((group) => [group.group, group.items.map((module) => module.label)])).toEqual([
      ['setup', ['Categories', 'Size lists and tags']],
      ['records', ['History']],
      ['foot', ['Practice', 'Help']],
    ]);
  });

  it.each(['customer', 'support', 'toString'])('gives %s, a role with no admin access, nothing', (role) => {
    expect(menuFor(role)).toEqual({ bottom: [], more: [], canAdd: false });
  });

  it.each([
    ['/admin', 'today'],
    ['/admin/', 'today'],
    ['/admin/products/', 'products'],
    ['/admin/products', 'products'],
    ['/admin/products/abc/price', 'products'],
    ['/admin/prices', 'prices'],
    ['/admin/categories/templates/new', 'categories'],
    ['/admin/nothing', null],
    ['/admin/productsx', null],
  ])('knows that %s is in %s', (pathname, id) => {
    expect(currentModule(pathname)).toBe(id);
  });

  it.each(ADMIN_MODULES.map((module) => [module.href, module.action] as const))(
    '%s has a page that asks for %s',
    (href, action) => {
      const file = pages.get(href);
      expect(file, `no page at ${href}`).toBeDefined();
      const asked = [...readFileSync(file!, 'utf8').matchAll(/openAdminPage\('([^']+)'\)/g)].map((match) => match[1]);
      expect(asked).toEqual([action]);
    },
  );

  // Home's browser tab title is set whole; every other page's comes from its name.
  it.each(ADMIN_MODULES.map((module) => [module.href, module.label] as const))('%s is headed "%s", as in the menu', (href, label) => {
    const source = readFileSync(pages.get(href)!, 'utf8');
    expect(source).toContain(`<PageHeader title="${label}"`);
    expect(source).toContain(href === '/admin' ? `absolute: '${label} | ARGIVA Admin'` : `title: '${label}'`);
  });
});
