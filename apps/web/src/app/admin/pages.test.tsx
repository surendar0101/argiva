import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RootLayout from '../layout';
import CategoriesPage from './categories/page';
import NewCategoryPage from './categories/new/page';
import CategoryPage from './categories/[id]/page';
import { saveCategoryAction } from './categories/actions';
import TemplatesPage from './categories/templates/page';
import NewTemplatePage from './categories/templates/new/page';
import TemplatePage from './categories/templates/[id]/page';
import SettingsPage from './settings/page';
import { metadata } from './layout';
import HelpPage from './help/page';
import HomePage, { metadata as homeMetadata } from './page';
import PlaygroundPage from './playground/page';
import SignInPage from './sign-in/page';
import StaffPage from './staff/page';

const m = vi.hoisted(() => ({
  config: {
    appEnv: 'local',
    baseUrl: 'http://localhost:3000',
    instagramUrl: undefined,
    defaultThemeId: 'quiet-luxury',
    auth: undefined as { secret: string; google?: { clientId: string; clientSecret: string } } | undefined,
  },
  openAdminPage: vi.fn(),
  leaveSignIn: vi.fn(),
  listStaff: vi.fn(),
  listCategories: vi.fn(),
  listTemplates: vi.fn(),
  listPendingRequests: vi.fn(),
  getPricingSettings: vi.fn(),
  readGuide: vi.fn(),
  playground: vi.fn(),
}));
vi.mock('../../server/admin/guide', () => ({ readGuide: m.readGuide }));
vi.mock('./guide/actions', () => ({ skipGuideAction: vi.fn(), showGuideAction: vi.fn() }));
vi.mock('../../components/admin/playground/playground', () => ({
  Playground: (props: object) => {
    m.playground(props);
    return <p>practice board</p>;
  },
}));
vi.mock('@argiva/config', () => ({ getConfig: () => m.config }));
vi.mock('next/server', () => ({ connection: () => Promise.resolve() }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
  useRouter: () => ({}),
  notFound: () => {
    throw new Error('NOT FOUND');
  },
}));
vi.mock('../../server/admin/categories', () => ({ listCategories: m.listCategories }));
vi.mock('../../server/admin/templates', () => ({ listTemplates: m.listTemplates }));
vi.mock('../../server/admin/change-requests', () => ({ listPendingRequests: m.listPendingRequests }));
vi.mock('../../server/admin/settings', () => ({ getPricingSettings: m.getPricingSettings }));
vi.mock('./categories/actions', () => ({ saveCategoryAction: vi.fn() }));
vi.mock('./categories/templates/actions', () => ({ saveTemplateAction: vi.fn() }));
vi.mock('./settings/actions', () => ({ saveSettingsAction: vi.fn() }));
vi.mock('./approvals/actions', () => ({ decideRequestAction: vi.fn() }));
vi.mock('../../server/admin/open-admin', () => ({ openAdminPage: m.openAdminPage, leaveSignIn: m.leaveSignIn }));
vi.mock('../../server/admin/staff', () => ({ listStaff: m.listStaff }));
vi.mock('./actions', () => ({ signOutAction: vi.fn() }));
vi.mock('./staff/actions', () => ({}));

const owner = { id: 'u1', name: 'Asha', email: 'asha@example.test', role: 'owner' as const };
const signInPage = async (query: Record<string, string> = {}) => render(await SignInPage({ searchParams: Promise.resolve(query) }));

beforeEach(() => {
  vi.resetAllMocks();
  m.config.auth = { secret: 's' };
});

afterEach(cleanup);

describe('the sign-in page', () => {
  it('hides the Google button without Google settings', async () => {
    await signInPage();
    expect(m.leaveSignIn).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Google/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
  });

  it('shows it when Google is set up', async () => {
    m.config.auth = { secret: 's', google: { clientId: 'id', clientSecret: 'secret' } };
    await signInPage();
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument();
  });

  it('shows one plain message for a refused Google sign-in', async () => {
    await signInPage({ problem: 'google' });
    expect(screen.getByRole('alert')).toHaveTextContent('Google sign-in did not work. Sign in with your email and password, or ask the Owner for help.');
  });

  it.each(['not_invited', 'account_not_linked', 'unable_to_link_account'])('keeps the reason "%s" off the screen and out of the address', async (error) => {
    await expect(signInPage({ problem: 'google', error, error_description: 'x' })).rejects.toThrow('REDIRECT /admin/sign-in?problem=google');
  });
});

describe('signed-in pages', () => {
  it('staff refuses a role that may not manage staff and reads nothing', async () => {
    m.openAdminPage.mockResolvedValue({ allowed: false, viewer: { ...owner, role: 'manager' } });
    render(await StaffPage());
    expect(m.openAdminPage).toHaveBeenCalledWith('staff.manage');
    expect(screen.getByRole('heading', { level: 1, name: 'You cannot open this page' })).toBeInTheDocument();
    expect(m.listStaff).not.toHaveBeenCalled();
  });

  it('the home title names the admin (a layout’s title pattern does not reach its own page)', () => {
    expect(homeMetadata.title).toEqual({ absolute: 'Home | ARGIVA Admin' });
  });

  it('are never indexed', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it('have no shop header, footer or cart', async () => {
    const markup = renderToStaticMarkup(await RootLayout({ children: <p>admin page</p> }));
    expect(markup).toContain('admin page');
    expect(markup).not.toContain('<header');
    expect(markup).not.toContain('<footer');
    expect(markup).not.toContain('<dialog');
    expect(markup).not.toContain('/collections');
  });
});

const category = {
  id: '11111111-1111-4111-8111-111111111111',
  version: 2,
  name: 'Hand-made',
  ratePaisePerGram: 120050,
  purity: '92.5' as const,
  purityVerified: false,
  finish: 'plain' as const,
  lines: [{ id: 'd', name: 'Design', basis: 'fixed' as const, value: 30000, customerVisible: true }],
  active: false,
  updatedAt: new Date(),
};
const template = { id: '22222222-2222-4222-8222-222222222222', version: 1, name: 'Usual', lines: category.lines, active: true };
const waiting = {
  id: 'r1',
  targetType: 'silver_category' as const,
  targetId: category.id,
  name: 'Hand-made',
  before: category,
  after: { ...category, ratePaisePerGram: 130000 },
  requestedBy: { id: 'u2', name: 'Meena' },
  createdAt: new Date('2026-11-27T09:30:00Z'),
  stale: false,
  nameTaken: false,
};
const at = (id: string) => ({ params: Promise.resolve({ id }) });

describe('pricing pages', () => {
  const as = (role: 'owner' | 'manager' | 'catalog_editor') => {
    m.openAdminPage.mockResolvedValue({ allowed: true, viewer: { ...owner, role } });
  };

  beforeEach(() => {
    m.listCategories.mockResolvedValue({ ok: true, categories: [category] });
    m.listTemplates.mockResolvedValue({ ok: true, templates: [template, { ...template, id: 'off', name: 'Old set', active: false }] });
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [waiting] });
    m.getPricingSettings.mockResolvedValue({
      rounding: { stepPaise: 100, mode: 'nearest' },
      gst: { enabled: false, rateBasisPoints: 300 },
      gstNumber: null,
      version: 0,
    });
    m.readGuide.mockResolvedValue({
      ok: true,
      guide: { role: 'owner', dismissed: false, categoryDone: true, roundingDone: false },
    });
  });

  it.each([
    ['categories', () => CategoriesPage(), 'pricing.view'],
    ['a category', () => CategoryPage(at(category.id)), 'pricing.view'],
    ['new category', () => NewCategoryPage(), 'pricing.edit'],
    ['templates', () => TemplatesPage(), 'pricing.view'],
    ['a template', () => TemplatePage(at(template.id)), 'pricing.view'],
    ['new template', () => NewTemplatePage(), 'pricing.edit'],
    ['settings', () => SettingsPage(), 'settings.edit'],
    ['home', () => HomePage(), 'pricing.view'],
    ['playground', () => PlaygroundPage(), 'pricing.view'],
    ['help', () => HelpPage(), 'pricing.view'],
  ] as const)('%s checks permission and reads nothing when refused', async (_name, page, action) => {
    m.openAdminPage.mockResolvedValue({ allowed: false, viewer: { ...owner, role: 'catalog_editor' } });
    render(await page());
    expect(m.openAdminPage).toHaveBeenCalledWith(action);
    expect(screen.getByRole('heading', { level: 1, name: 'You cannot open this page' })).toBeInTheDocument();
    for (const read of [m.listCategories, m.listTemplates, m.listPendingRequests, m.getPricingSettings, m.readGuide, m.playground]) {
      expect(read).not.toHaveBeenCalled();
    }
  });

  it('lists categories readably, with ways to add one', async () => {
    as('manager');
    render(await CategoriesPage());
    expect(screen.getByRole('link', { name: 'Hand-made' })).toHaveAttribute('href', `/admin/categories/${category.id}`);
    expect(screen.getByText(/₹1,200.50 per gram/)).toBeInTheDocument();
    expect(screen.getByText('Deactivated')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add a category' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Charge templates' })).toHaveAttribute('href', '/admin/categories/templates');
  });

  it('says when there are no categories, inventing none', async () => {
    as('owner');
    m.listCategories.mockResolvedValue({ ok: true, categories: [] });
    render(await CategoriesPage());
    expect(screen.getByText('No categories yet.')).toBeInTheDocument();
  });

  it.each([
    ['categories', () => CategoriesPage()],
    ['a category', () => CategoryPage(at(category.id))],
    ['templates', () => TemplatesPage()],
    ['a template', () => TemplatePage(at(template.id))],
  ] as const)('a Catalog Editor sees %s with no edit controls', async (_name, page) => {
    as('catalog_editor');
    render(await page());
    expect(screen.getAllByText(/Hand-made|Usual/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Add/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Sign out']);
    expect(m.listPendingRequests).not.toHaveBeenCalled();
  });

  it('shows a Catalog Editor the whole category in rupees', async () => {
    as('catalog_editor');
    render(await CategoryPage(at(category.id)));
    expect(screen.getByText('₹1,200.50')).toBeInTheDocument();
    expect(screen.getByText(/Design: ₹300 fixed amount; customers may see it/)).toBeInTheDocument();
  });

  it('gives a Manager the form, says a change is waiting, and offers only active templates', async () => {
    as('manager');
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [{ ...waiting, requestedBy: { id: 'u1', name: 'Meena' } }] });
    render(await CategoryPage(at(category.id)));
    expect(screen.getByLabelText('Name')).toHaveValue('Hand-made');
    expect(screen.getByText(/asked by Meena.*waiting for the Owner/i)).toBeInTheDocument();
    expect(screen.getByText(/saving the values in use now withdraws it/i)).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Usual' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Old set' })).not.toBeInTheDocument();
  });

  it.each([
    ['category', () => CategoryPage(at(category.id))],
    ['template', () => TemplatePage(at(template.id))],
  ])('tells a Manager that saving a %s unchanged leaves someone else’s request waiting', async (what, page) => {
    as('manager');
    m.listPendingRequests.mockResolvedValue({
      ok: true,
      requests: [
        what === 'category' ? waiting : { ...waiting, targetType: 'charge_template' as const, targetId: template.id },
      ],
    });
    render(await page());
    expect(document.body).toHaveTextContent('Saving different values replaces the waiting change.');
    expect(document.body).toHaveTextContent(
      'Saving the values in use now leaves it waiting, because someone else asked for it.',
    );
    expect(document.body).not.toHaveTextContent(/withdraws it/i);
  });

  it.each([
    ['manager', /Nothing in the form below is in use until it is saved and the Owner approves it/],
    ['owner', /Nothing in the form below is in use until you save it/],
  ] as const)('never tells a %s that the form shows the values in use', async (role, words) => {
    as(role);
    render(await CategoryPage(at(category.id)));
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/values below|in use now\./i);
    expect(screen.getByRole('link', { name: /on Home/ })).toBeInTheDocument();
  });

  it('after a Manager’s change is sent, says the typed values are not in use', async () => {
    as('manager');
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [] });
    vi.mocked(saveCategoryAction).mockResolvedValue({ status: 'saved', message: 'Sent for approval. Nothing changes until the Owner approves it.' });
    const view = render(await CategoryPage(at(category.id)));
    const rate = screen.getByLabelText('Silver rate per gram (rupees)');
    await userEvent.clear(rate);
    await userEvent.type(rate, '1400');
    await userEvent.click(screen.getByRole('button', { name: 'Save category' }));
    await waitFor(() => expect(screen.getByText(/^Sent for approval/)).toBeInTheDocument());
    // The server draws the page again, now with the waiting request.
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [waiting] });
    view.rerender(await CategoryPage(at(category.id)));
    expect(rate).toHaveValue('1400');
    expect(screen.getByText(/Nothing in the form below is in use until it is saved and the Owner approves it/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/values below|in use now\./i);
  });

  it.each([
    ['manager', { stale: true }, /this was changed after it was asked for.*Send the change again\./i],
    ['manager', { nameTaken: true }, /the name it asks for is already used.*Send the change again with a different name\./i],
    ['owner', { stale: true }, /this was changed after it was asked for.*Reject it on Home/i],
    ['owner', { nameTaken: true }, /the name it asks for is already used.*Reject it on Home/i],
  ] as const)('does not tell a %s that a request which is %j is waiting', async (role, flags, words) => {
    as(role);
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [{ ...waiting, ...flags }] });
    for (const page of [() => CategoryPage(at(category.id))]) {
      render(await page());
      expect(document.body).toHaveTextContent(/asked by Meena .* can no longer be approved/i);
      expect(document.body).toHaveTextContent(words);
      expect(document.body).not.toHaveTextContent(/is waiting for the Owner|withdraws it/i);
    }
  });

  it.each([
    ['category', () => CategoryPage(at(category.id))],
    ['template', () => TemplatePage(at(template.id))],
  ])('says when it cannot check for a waiting change to a %s', async (_what, page) => {
    as('manager');
    m.listPendingRequests.mockResolvedValue({ ok: false, reason: 'unavailable', message: 'Something went wrong.' });
    render(await page());
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Whether a change is waiting for approval could not be checked. Reload the page to try again.',
    );
    expect(screen.getByRole('button', { name: /^Save/ })).toBeInTheDocument();
  });

  it('does not mention requests for other items', async () => {
    as('owner');
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [{ ...waiting, targetId: 'another' }] });
    render(await CategoryPage(at(category.id)));
    expect(screen.queryByText(/waiting/i)).not.toBeInTheDocument();
  });

  it.each([
    ['category', () => CategoryPage(at('nope'))],
    ['template', () => TemplatePage(at('nope'))],
  ])('an unknown %s is not found', async (_name, page) => {
    as('owner');
    await expect(page()).rejects.toThrow('NOT FOUND');
  });

  it('shows a plain message when the list cannot be read', async () => {
    as('owner');
    m.listCategories.mockResolvedValue({ ok: false, reason: 'unavailable', message: 'Something went wrong.' });
    render(await CategoryPage(at(category.id)));
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong.');
  });

  it('shows the settings form to the Owner only after the check', async () => {
    as('owner');
    render(await SettingsPage());
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeInTheDocument();
    expect(m.openAdminPage.mock.invocationCallOrder[0]).toBeLessThan(m.getPricingSettings.mock.invocationCallOrder[0]!);
  });

  it('home shows the Owner each waiting change with a way to decide', async () => {
    as('owner');
    render(await HomePage());
    expect(screen.getByRole('heading', { level: 2, name: 'Approvals waiting' })).toBeInTheDocument();
    expect(screen.getByText(/Asked by Meena on 27 Nov 2026, 3:00/)).toBeInTheDocument();
    expect(screen.getByText('₹1,300')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve the change to Hand-made' })).toBeInTheDocument();
  });

  it('home shows a Manager what is waiting without deciding', async () => {
    as('manager');
    render(await HomePage());
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Approve|Reject/ })).not.toBeInTheDocument();
  });

  it('home reads no requests for a Catalog Editor', async () => {
    as('catalog_editor');
    render(await HomePage());
    expect(m.listPendingRequests).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'categories and charges' })).toHaveAttribute('href', '/admin/categories');
  });
});

describe('home, playground and help', () => {
  const as = (role: 'owner' | 'manager' | 'catalog_editor') => {
    m.openAdminPage.mockResolvedValue({ allowed: true, viewer: { ...owner, role } });
  };
  beforeEach(() => {
    m.listCategories.mockResolvedValue({ ok: true, categories: [category] });
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [] });
    m.readGuide.mockResolvedValue({ ok: true, guide: { role: 'owner', dismissed: false, categoryDone: true, roundingDone: false } });
  });

  it('home shows the checklist for the viewer, then approvals waiting', async () => {
    as('owner');
    render(await HomePage());
    expect(m.readGuide).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1' }));
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Getting started', 'Approvals waiting']);
    expect(screen.getByText('1 of 3 steps done.')).toBeInTheDocument();
  });

  it('home says when the guide cannot be loaded, and still shows the rest', async () => {
    as('owner');
    m.readGuide.mockResolvedValue({ ok: false, reason: 'unavailable', message: 'x' });
    render(await HomePage());
    expect(screen.getByRole('alert')).toHaveTextContent('The getting-started guide could not be loaded.');
    expect(screen.getByRole('heading', { level: 2, name: 'Approvals waiting' })).toBeInTheDocument();
  });

  it.each(['owner', 'manager', 'catalog_editor'] as const)('gives the %s playground only what copying a category needs', async (role) => {
    as(role);
    render(await PlaygroundPage());
    expect(m.openAdminPage).toHaveBeenCalledWith('pricing.view');
    expect(m.listCategories).toHaveBeenCalledWith(expect.objectContaining({ role }));
    const { id, name, ratePaisePerGram, lines, active } = category;
    expect(m.playground).toHaveBeenCalledWith({
      userId: 'u1',
      real: { ok: true, categories: [{ id, name, ratePaisePerGram, lines, active }] },
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Playground (practice)' })).toBeInTheDocument();
    for (const read of [m.getPricingSettings, m.listPendingRequests, m.readGuide]) expect(read).not.toHaveBeenCalled();
  });

  it('the playground still opens when categories cannot be read, passing no error details', async () => {
    as('owner');
    m.listCategories.mockResolvedValue({ ok: false, reason: 'unavailable', message: 'Something went wrong.' });
    render(await PlaygroundPage());
    expect(m.playground).toHaveBeenCalledWith({ userId: 'u1', real: { ok: false } });
  });

  it('help works every example out with the pricing module and offers the guide again', async () => {
    as('catalog_editor');
    render(await HelpPage());
    const page = screen.getByRole('main');
    for (const words of [
      '24.1 g × ₹100 per gram',
      '₹2,410',
      '₹3,192',
      '₹3,433',
      'Silver went up ₹10 per gram, so this 24.1 g piece rose by ₹241.',
      'GST ₹95.76',
      '₹3,288',
      '₹3,200',
      '₹500',
      'a price like this will be marked as hand-set',
    ]) {
      expect(page).toHaveTextContent(words);
    }
    const rounding = within(screen.getByRole('table', { name: 'Rounding ₹3,433' }));
    expect(rounding.getAllByRole('row').slice(1).map((r) => r.textContent)).toEqual([
      '₹1₹3,433₹3,433',
      '₹10₹3,430₹3,440',
      '₹50₹3,450₹3,450',
    ]);
    expect(page).toHaveTextContent(/made-up/i);
    expect(screen.getByRole('button', { name: 'Show the getting-started guide again' })).toBeInTheDocument();
    expect(m.listCategories).not.toHaveBeenCalled();
  });
});

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
const sources = (dir: string) => files(join(__dirname, dir)).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));

describe('rules for every admin screen', () => {
  const pages = sources('.').filter((f) => f.endsWith('page.tsx') && !f.includes('[...'));

  it('getPricingSettings is only called after a check', () => {
    const callers = sources('..').filter((f) => /getPricingSettings\(/.test(readFileSync(f, 'utf8')));
    expect(callers).toEqual([join(__dirname, 'settings/page.tsx')]);
    const source = readFileSync(callers[0]!, 'utf8');
    expect(source.indexOf("openAdminPage('settings.edit')")).toBeGreaterThan(0);
    expect(source.indexOf("openAdminPage('settings.edit')")).toBeLessThan(source.indexOf('getPricingSettings('));
  });

  it.each(pages)('%s checks on the server', (file) => {
    expect(readFileSync(file, 'utf8')).toMatch(/await (openAdminPage\(|requireStep\(|leaveSignIn\()/);
  });

  it('every file of server actions checks on the server', () => {
    const actions = sources('.').filter((f) => f.endsWith('actions.ts'));
    expect(actions.length).toBeGreaterThanOrEqual(7);
    for (const file of actions) {
      expect(readFileSync(file, 'utf8')).toMatch(/^'use server';/);
      expect(readFileSync(file, 'utf8')).toMatch(/openAdminAction\(|requireStep\(/);
    }
  });

  it('the browser calls no code or password address, nor the library’s own browser tools', () => {
    for (const file of [...sources('.'), ...sources('../../components')]) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(
        /two-factor\/|\/change-password['"`]\s*,\s*\{|api\/auth\/change-password|better-auth\/(client|react)|trustDevice|rememberMe|setInterval/,
      );
    }
  });
});
