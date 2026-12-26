import { cleanup, render as draw, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RootLayout from '../layout';
import CategoriesPage from './(signed-in)/categories/page';
import NewCategoryPage from './(signed-in)/categories/new/page';
import CategoryPage from './(signed-in)/categories/[id]/page';
import { saveCategoryAction } from './(signed-in)/categories/actions';
import TemplatesPage from './(signed-in)/categories/templates/page';
import NewTemplatePage from './(signed-in)/categories/templates/new/page';
import TemplatePage from './(signed-in)/categories/templates/[id]/page';
import SettingsPage from './(signed-in)/settings/page';
import { metadata } from './layout';
import HelpPage from './(signed-in)/help/page';
import HomePage, { metadata as homeMetadata } from './(signed-in)/(today)/page';
import PlaygroundPage from './(signed-in)/playground/page';
import SignInPage from './sign-in/page';
import StaffPage from './(signed-in)/staff/page';
import { AdminFrame } from '../../components/admin/frame/admin-frame';

/** A signed-in page inside the frame that holds it: here without a menu, so with `main` and Sign out only. */
const render = (ui: ReactNode) => draw(<AdminFrame viewer={null}>{ui}</AdminFrame>);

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
  getShopSettings: vi.fn(),
  readGuide: vi.fn(),
  playground: vi.fn(),
  listProducts: vi.fn(),
  countPriceReview: vi.fn(),
}));
vi.mock('../../server/admin/product-reads', () => ({ listProducts: m.listProducts }));
vi.mock('../../server/admin/price-review', () => ({ countPriceReview: m.countPriceReview }));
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
const note = vi.hoisted(() => ({ signedOut: false, forget: vi.fn(() => Promise.resolve()) }));
vi.mock('next/headers', () => ({ cookies: () => Promise.resolve({ has: (name: string) => note.signedOut && name === 'argiva.admin.signed-out' }) }));
vi.mock('./sign-out-action', () => ({ signOutPlainAction: vi.fn(), forgetSignOutNoteAction: note.forget }));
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
vi.mock('./(signed-in)/categories/actions', () => ({ saveCategoryAction: vi.fn() }));
vi.mock('./(signed-in)/categories/templates/actions', () => ({ saveTemplateAction: vi.fn() }));
vi.mock('../../server/shop-settings', () => ({ getShopSettings: m.getShopSettings }));
vi.mock('./(signed-in)/settings/actions', () => ({ saveSettingsAction: vi.fn(), saveWhatsappAction: vi.fn() }));
vi.mock('./approvals/actions', () => ({ decideRequestAction: vi.fn(), decideRequestsAction: vi.fn(), decideBatchAction: vi.fn() }));
vi.mock('../../server/admin/open-admin', () => ({ openAdminPage: m.openAdminPage, leaveSignIn: m.leaveSignIn }));
vi.mock('../../server/admin/staff', () => ({ listStaff: m.listStaff }));
vi.mock('./actions', () => ({ signOutAction: vi.fn() }));
vi.mock('./(signed-in)/staff/actions', () => ({
  addStaffAction: vi.fn(),
  setRoleAction: vi.fn(),
  deactivateAction: vi.fn(),
  reactivateAction: vi.fn(),
  resetPasswordAction: vi.fn(),
  resetAuthenticatorAction: vi.fn(),
}));

const owner = { id: 'u1', name: 'Asha', email: 'asha@example.test', role: 'owner' as const };
const signInPage = async (query: Record<string, string> = {}) => draw(await SignInPage({ searchParams: Promise.resolve(query) }));

beforeEach(() => {
  vi.resetAllMocks();
  m.config.auth = { secret: 's' };
  m.listProducts.mockResolvedValue({ ok: true, products: [] });
  note.signedOut = false;
  note.forget.mockReset().mockResolvedValue(undefined);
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

  it('clears the practice left on this device, and keeps the "tried" notes', async () => {
    const keys = ['argiva.practice.v1', 'argiva.practice.products.v1'];
    for (const key of [...keys, 'argiva.practice.tried.u1']) window.localStorage.setItem(key, 'yes');
    await signInPage();
    expect(keys.map((key) => window.localStorage.getItem(key))).toEqual([null, null]);
    expect(window.localStorage.getItem('argiva.practice.tried.u1')).toBe('yes');
    window.localStorage.clear();
  });

  it('finishes a sign-out it was told of by the cookie, once, and takes no notice of the address', async () => {
    window.localStorage.setItem('argiva.admin.person', 'asha|1');
    await signInPage({ signedOut: '1' });
    expect(window.localStorage.getItem('argiva.admin.person')).toBe('asha|1');
    expect(note.forget).not.toHaveBeenCalled();
    cleanup();
    note.signedOut = true;
    await signInPage();
    expect(window.localStorage.getItem('argiva.admin.person')).toMatch(/^\|/);
    expect(note.forget).toHaveBeenCalledTimes(1);
    window.localStorage.clear();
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

  it('heads the list of people "Everyone", under the page’s own "People"', async () => {
    m.openAdminPage.mockResolvedValue({ allowed: true, viewer: owner });
    m.listStaff.mockResolvedValue({ ok: true, people: [] });
    render(await StaffPage());
    expect(screen.getByRole('heading', { level: 1, name: 'People' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Add a person', 'Everyone']);
  });

  it('the home title names the admin (a layout’s title pattern does not reach its own page)', () => {
    expect(homeMetadata.title).toEqual({ absolute: 'Today | ARGIVA Admin' });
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
    m.countPriceReview.mockResolvedValue({ ok: true, count: 0 });
    m.getPricingSettings.mockResolvedValue({
      rounding: { stepPaise: 100, mode: 'nearest' },
      gst: { enabled: false, rateBasisPoints: 300 },
      gstNumber: null,
      version: 0,
    });
    m.getShopSettings.mockResolvedValue({ whatsappEnabled: true, whatsappNumber: '919876543210', version: 2 });
    m.readGuide.mockResolvedValue({
      ok: true,
      guide: { role: 'owner', dismissed: false, categoryDone: true, roundingDone: false, productDone: false, photoDone: false, publishDone: false },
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
    ['playground', () => PlaygroundPage({ searchParams: Promise.resolve({}) }), 'pricing.view'],
    ['help', () => HelpPage(), 'pricing.view'],
  ] as const)('%s checks permission and reads nothing when refused', async (_name, page, action) => {
    m.openAdminPage.mockResolvedValue({ allowed: false, viewer: { ...owner, role: 'catalog_editor' } });
    render(await page());
    expect(m.openAdminPage).toHaveBeenCalledWith(action);
    expect(screen.getByRole('heading', { level: 1, name: 'You cannot open this page' })).toBeInTheDocument();
    for (const read of [m.listCategories, m.listTemplates, m.listPendingRequests, m.getPricingSettings, m.getShopSettings, m.readGuide, m.playground, m.listProducts, m.countPriceReview]) {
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
    expect(screen.getAllByRole('button').map((button) => button.textContent).filter((name) => !name?.startsWith('More'))).toEqual(['Sign out']);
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
    expect(screen.getByRole('link', { name: /on Today/ })).toBeInTheDocument();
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
    ['owner', true],
    ['manager', false],
  ] as const)('after the %s saves a category, the link to review prices shows: %s', async (role, shown) => {
    as(role);
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [] });
    vi.mocked(saveCategoryAction).mockResolvedValue({ status: 'saved', message: 'Saved.' });
    render(await CategoryPage(at(category.id)));
    await userEvent.click(screen.getByRole('button', { name: 'Save category' }));
    await waitFor(() => expect(screen.getByText('Saved.')).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: 'Review the prices' }) !== null).toBe(shown);
  });

  it('after the Owner saves the settings, the link to review prices shows', async () => {
    as('owner');
    const { saveSettingsAction } = await import('./(signed-in)/settings/actions');
    vi.mocked(saveSettingsAction).mockResolvedValue({ status: 'saved', message: 'Saved. The settings apply now.' });
    render(await SettingsPage());
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByRole('link', { name: 'Review the prices' })).toHaveAttribute('href', '/admin/prices');
  });

  it.each([
    ['manager', { stale: true }, /this was changed after it was asked for.*Send the change again\./i],
    ['manager', { nameTaken: true }, /the name it asks for is already used.*Send the change again with a different name\./i],
    ['owner', { stale: true }, /this was changed after it was asked for.*Reject it on Today/i],
    ['owner', { nameTaken: true }, /the name it asks for is already used.*Reject it on Today/i],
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

  it('shows the Owner the Ask on WhatsApp form, with what is saved, after the check', async () => {
    as('owner');
    render(await SettingsPage());
    expect(screen.getByRole('heading', { name: 'Ask on WhatsApp' })).toBeInTheDocument();
    expect(screen.getByLabelText('Show it in the shop')).toHaveValue('yes');
    expect(screen.getByLabelText('WhatsApp number')).toHaveValue('+919876543210');
    expect(screen.getByRole('button', { name: 'Save WhatsApp setting' })).toBeInTheDocument();
    expect(m.openAdminPage.mock.invocationCallOrder[0]).toBeLessThan(m.getShopSettings.mock.invocationCallOrder[0]!);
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

  it.each(['owner', 'manager'] as const)('home tells the %s how many prices are out of date, with a link', async (role) => {
    as(role);
    m.countPriceReview.mockResolvedValue({ ok: true, count: 12 });
    render(await HomePage());
    expect(screen.getByText('12 prices are out of date.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review prices' })).toHaveAttribute('href', '/admin/prices');
  });

  it('home says one price in the singular, and nothing when every price is up to date', async () => {
    as('owner');
    m.countPriceReview.mockResolvedValue({ ok: true, count: 1 });
    const view = render(await HomePage());
    expect(screen.getByText('1 price is out of date.')).toBeInTheDocument();
    view.unmount();
    m.countPriceReview.mockResolvedValue({ ok: true, count: 0 });
    render(await HomePage());
    expect(screen.queryByText(/out of date/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Review prices' })).not.toBeInTheDocument();
  });

  it('home says when the count of out-of-date prices could not be read', async () => {
    as('owner');
    m.countPriceReview.mockResolvedValue({ ok: false, reason: 'unavailable', message: 'Something went wrong.' });
    render(await HomePage());
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong.');
  });

  it('home lets the Owner, and only the Owner, tick requests to decide them together', async () => {
    const price = { ...waiting, id: 'r2', targetType: 'size_price' as const, targetId: 's1', target: 'Size 12', product: { code: 'K-1' }, waitingPieces: 0, before: null, after: null, name: 'Kada' };
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [price] });
    as('owner');
    const view = render(await HomePage());
    expect(screen.getByRole('checkbox', { name: /Tick Kada, Size 12/ })).toBeInTheDocument();
    view.unmount();
    as('manager');
    render(await HomePage());
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('home reads no requests for a Catalog Editor', async () => {
    as('catalog_editor');
    render(await HomePage());
    expect(m.countPriceReview).not.toHaveBeenCalled();
    expect(screen.queryByText(/out of date/)).not.toBeInTheDocument();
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
    m.readGuide.mockResolvedValue({ ok: true, guide: { role: 'owner', dismissed: false, categoryDone: true, roundingDone: false, productDone: false, photoDone: false, publishDone: false } });
  });

  it('home shows the checklist for the viewer, then approvals waiting', async () => {
    as('owner');
    render(await HomePage());
    expect(m.readGuide).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1' }));
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Getting started',
      'Approvals waiting',
      'Drafts',
      'Waiting for a price',
      'Low stock',
      'Published',
    ]);
    expect(screen.getByText('1 of 8 steps done.')).toBeInTheDocument();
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
    render(await PlaygroundPage({ searchParams: Promise.resolve({}) }));
    expect(m.openAdminPage).toHaveBeenCalledWith('pricing.view');
    expect(m.listCategories).toHaveBeenCalledWith(expect.objectContaining({ role }));
    const { id, name, ratePaisePerGram, lines, active } = category;
    expect(m.playground).toHaveBeenCalledWith({
      userId: 'u1',
      role,
      tab: 'prices',
      real: { ok: true, categories: [{ id, name, ratePaisePerGram, lines, active }] },
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Practice' })).toBeInTheDocument();
    for (const read of [m.getPricingSettings, m.listPendingRequests, m.readGuide]) expect(read).not.toHaveBeenCalled();
  });

  it('the playground still opens when categories cannot be read, passing no error details', async () => {
    as('owner');
    m.listCategories.mockResolvedValue({ ok: false, reason: 'unavailable', message: 'Something went wrong.' });
    render(await PlaygroundPage({ searchParams: Promise.resolve({}) }));
    expect(m.playground).toHaveBeenCalledWith({ userId: 'u1', role: 'owner', tab: 'prices', real: { ok: false } });
  });

  it('opens practice products when the address asks for them', async () => {
    as('manager');
    render(await PlaygroundPage({ searchParams: Promise.resolve({ tab: 'products' }) }));
    expect(m.playground).toHaveBeenCalledWith(expect.objectContaining({ tab: 'products' }));
  });

  it('opens the practice prices when the address asks for them', async () => {
    as('manager');
    render(await PlaygroundPage({ searchParams: Promise.resolve({ tab: 'products', view: 'prices' }) }));
    expect(m.playground).toHaveBeenCalledWith(expect.objectContaining({ tab: 'products', view: 'prices' }));
  });

  it('help explains a rate change, approving, many at once, offers and history, in the screens’ words', async () => {
    as('manager');
    render(await HelpPage());
    for (const name of ['Changing the silver rate in three steps', 'Approving a Manager’s prices', 'Changing many prices at once', 'Offers', 'History']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    const page = screen.getByRole('main');
    for (const words of [
      'Saving a rate, charge, rounding or GST changes no saved price.',
      'Typed by hand',
      'Keep my price',
      'Use worked-out price',
      'India time',
      'Shoppers see an offer while it runs',
      'Try your own in Practice, which changes nothing real.',
      'for everything on the Size lists and tags screen.',
    ]) {
      expect(page).toHaveTextContent(words);
    }
    expect(page).not.toHaveTextContent('comes in a later stage');
    expect(page.textContent).not.toMatch(/by piece|by count|calculator|piece rate|composition|calculated price/i);
    expect(screen.getByRole('link', { name: /Prices, Offers/ })).toHaveAttribute('href', '/admin/prices?tab=offers');
    expect(screen.getByRole('link', { name: 'Prices in Practice' })).toHaveAttribute('href', '/admin/playground?tab=products&view=prices');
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
      'a price like this is marked Typed by hand',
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
    expect(page).toHaveTextContent('practice does not ask for or check a GST number');
    expect(screen.getByRole('button', { name: 'Show the getting-started guide again' })).toBeInTheDocument();
    expect(m.listCategories).not.toHaveBeenCalled();
  });

  it('help explains photos and publishing as the code works, including what shoppers see', async () => {
    as('owner');
    render(await HelpPage());
    const page = screen.getByRole('main');
    expect(screen.getByRole('heading', { name: 'Photos and publishing' })).toBeInTheDocument();
    for (const words of [
      'up to 5 photos',
      'private to staff',
      'shoppers see them',
      'Only the Owner and Managers can publish',
      'Once it is published, only the Owner and Managers can change its details or photos',
      'an Editor can still restock',
      'is refused and names the item. Unpublish it first',
      'never uploaded and are gone when you leave the page',
    ]) {
      expect(page.textContent.replace(/\s+/g, ' ')).toContain(words);
    }
  });
});

const stocked = {
  code: 'C-1',
  categoryId: 'c',
  categoryName: 'Rings',
  state: 'draft' as const,
  tracking: 'count' as const,
  method: 'piece_rate' as const,
  version: 1,
  updatedAt: new Date(),
  waitingPrice: false,
  lowStock: false,
  stockLimit: 1,
  availablePieces: 0,
  lowSizes: [] as { label: string | null; quantity: number }[],
};
const products = [
  { ...stocked, id: 'd', name: 'Draft ring', waitingPrice: true },
  {
    ...stocked,
    id: 'c',
    name: 'Counted ring',
    state: 'published' as const,
    lowStock: true,
    lowSizes: [
      { label: '12', quantity: 1 },
      { label: null, quantity: 0 },
    ],
  },
  {
    ...stocked,
    id: 'k',
    name: 'Pieced kada',
    state: 'published' as const,
    tracking: 'piece' as const,
    lowStock: true,
    stockLimit: 3,
    availablePieces: 2,
  },
];

describe('products on home', () => {
  const home = async (role: 'owner' | 'manager' | 'catalog_editor', list: object[] = products) => {
    m.openAdminPage.mockResolvedValue({ allowed: true, viewer: { ...owner, role } });
    m.readGuide.mockResolvedValue({ ok: false });
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [] });
    m.listProducts.mockResolvedValue({ ok: true, products: list });
    render(await HomePage());
  };
  const section = (name: string) => within(screen.getByRole('region', { name }));
  const links = (name: string) =>
    section(name)
      .queryAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href')]);

  it.each(['owner', 'manager'] as const)('shows a %s drafts, items waiting for a price and low stock', async (role) => {
    await home(role);
    expect(m.listProducts).toHaveBeenCalledTimes(1);
    expect(m.listProducts).toHaveBeenCalledWith(expect.objectContaining({ role }));
    expect(links('Drafts')).toEqual([['Draft ring', '/admin/products/d']]);
    expect(screen.getByRole('main')).not.toHaveTextContent(/By count|By piece/);
    expect(section('Low stock').getAllByText('All the same').length).toBeGreaterThan(0);
    expect(links('Waiting for a price')).toEqual([['Draft ring', '/admin/products/d/price']]);
    expect(links('Low stock')).toEqual([
      ['Counted ring', '/admin/products/c#section-sizes'],
      ['Pieced kada', '/admin/products/k#section-sizes'],
    ]);
  });

  it('says which sizes are low by count, and how many pieces are left by piece', async () => {
    await home('owner');
    const low = screen.getByRole('region', { name: 'Low stock' });
    expect(low).toHaveTextContent('Size 12: 1 left');
    expect(low).toHaveTextContent('One size: 0 left');
    expect(low).toHaveTextContent('2 pieces available (limit 3)');
  });

  it('tells a Manager that a price goes to the Owner', async () => {
    await home('manager');
    expect(screen.getByRole('region', { name: 'Waiting for a price' })).toHaveTextContent(/send.*to the Owner/i);
  });

  it('never asks a Catalog Editor to price anything', async () => {
    await home('catalog_editor');
    expect(screen.queryByRole('region', { name: 'Waiting for a price' })).not.toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveTextContent(/price(?!s)\b.*(set|send)|set (a|the|its) price|waiting for a price/i);
    expect(screen.queryAllByRole('link').filter((link) => link.getAttribute('href')?.endsWith('/price'))).toEqual([]);
    expect(links('Drafts')).toEqual([['Draft ring', '/admin/products/d']]);
    expect(links('Low stock').map(([name]) => name)).toEqual(['Counted ring', 'Pieced kada']);
  });

  it.each(['owner', 'manager'] as const)('shows a %s which products are published, and that shoppers see none', async (role) => {
    await home(role);
    expect(links('Published')).toEqual([
      ['Counted ring', '/admin/products/c#section-publish'],
      ['Pieced kada', '/admin/products/k#section-publish'],
    ]);
    expect(screen.getByRole('region', { name: 'Published' })).toHaveTextContent(/shoppers can see them in the shop/);
  });

  it('does not show a Catalog Editor the list of published products, but says which low ones are', async () => {
    await home('catalog_editor');
    expect(screen.queryByRole('region', { name: 'Published' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Low stock' })).getAllByText('Published')).toHaveLength(2);
  });

  it('says when each list is empty', async () => {
    await home('owner', []);
    for (const [name, words] of [
      ['Drafts', 'No drafts.'],
      ['Waiting for a price', 'Nothing is waiting for a price.'],
      ['Low stock', 'Nothing is low on stock.'],
      ['Published', 'Nothing is published.'],
    ] as const) {
      expect(section(name).getByText(words)).toBeInTheDocument();
    }
  });

  it('shows the first five of a long list, with a way to the rest', async () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ ...stocked, id: `p${i}`, name: `Ring ${i}`, waitingPrice: true, lowStock: true }));
    await home('owner', many);
    for (const [name, filter, all] of [
      ['Drafts', 'draft', 'See all 7 drafts in Products'],
      ['Waiting for a price', 'needs_price', 'See all 7 waiting for a price in Products'],
      ['Low stock', 'low_stock', 'See all 7 low on stock in Products'],
    ] as const) {
      expect(links(name)).toHaveLength(6);
      expect(links(name).at(-1)).toEqual([all, `/admin/products?chip=${filter}`]);
    }
  });

  it('says once when products cannot be read, and keeps the rest', async () => {
    m.openAdminPage.mockResolvedValue({ allowed: true, viewer: owner });
    m.readGuide.mockResolvedValue({ ok: false });
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [] });
    m.listProducts.mockResolvedValue({ ok: false, reason: 'unavailable', message: 'Products could not be read.' });
    render(await HomePage());
    expect(screen.getByText(/Products could not be read\./)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Drafts' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Approvals waiting' })).toBeInTheDocument();
  });
});

describe('help about products', () => {
  const read = async () => {
    m.openAdminPage.mockResolvedValue({ allowed: true, viewer: { ...owner, role: 'catalog_editor' } });
    render(await HelpPage());
    return screen.getByRole('main');
  };

  it.each([
    'Adding and changing a product',
    'All the same, or each one different',
    'Typing a price, or working it out from the weight',
    'Restocking: what waits for the Owner and what does not',
    'Low stock',
    'Saved prices stay as they are',
  ])('has a part called "%s"', async (name) => {
    await read();
    expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
  });

  it.each([
    'Shoppers see a product once it is published.',
    'A Catalog Editor can never change a saved price or charges.',
    'Changing the weight of a piece or size priced from its weight clears its price.',
    'Only the Owner can make a change that clears or removes a saved price. A Manager or Catalog Editor is told to ask the Owner.',
    'A price that is only waiting for approval is not a saved price.',
    'A later change to a silver rate, a charge, rounding or GST changes no saved price yet.',
  ])('says: %s', async (words) => {
    expect(await read()).toHaveTextContent(words);
  });

  it('tells every role who sets prices, without saying the reader can', async () => {
    const page = await read();
    expect(page).toHaveTextContent(
      'Products, sizes, stock and prices can be entered now, starting on Products. The Owner and Managers set prices; a Manager’s price waits for the Owner.',
    );
    expect(page).not.toHaveTextContent(/you can enter/i);
  });

  it('says when a product can show as low at all', async () => {
    expect(await read()).toHaveTextContent('Where each one is different, all the available pieces of the product are counted together, and the product shows only once it has had a piece. An archived product never shows.');
  });

  it('explains a typed price in one place', async () => {
    await read();
    expect(screen.queryByRole('heading', { name: 'Piece rate' })).not.toBeInTheDocument();
    const part = screen.getByRole('heading', { name: 'Typing a price, or working it out from the weight' });
    expect(part.parentElement).toHaveTextContent(/You type the price, for example ₹500.*GST, when on at the time it is saved, is added to it\./);
  });

  it('works the restocking rule through with the shared rules', async () => {
    const page = await read();
    for (const words of [
      'Size 6 of a made-up toe ring with a typed price, each one different, has an approved price of ₹500.',
      'each of the 3 new pieces takes ₹500 and is Available at once',
      'a made-up kada of 24.1 g, priced from its weight and also each one different',
      'is Waiting for a price',
      'The shop suggests ₹3,192',
      'For example, a product whose pieces are each different has 3 pieces.',
      'With 3 pieces available and a limit of 1, it is not low.',
      'After 2 are sold, 1 is left, so it shows as low.',
    ]) {
      expect(page).toHaveTextContent(words);
    }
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
    // Quick add reads rounding and GST, to work a price out, only for those who may set prices.
    const checked = { 'products/new': 'products.edit', settings: 'settings.edit' };
    expect(callers.sort()).toEqual(Object.keys(checked).map((at) => join(__dirname, `(signed-in)/${at}/page.tsx`)));
    for (const [at, action] of Object.entries(checked)) {
      const source = readFileSync(join(__dirname, `(signed-in)/${at}/page.tsx`), 'utf8');
      expect(source.indexOf(`openAdminPage('${action}')`)).toBeGreaterThan(0);
      expect(source.indexOf(`openAdminPage('${action}')`)).toBeLessThan(source.indexOf('getPricingSettings('));
    }
    expect(readFileSync(callers[0]!, 'utf8')).toContain("can(viewer.role, 'products.price') ? getPricingSettings()");
  });

  it('getShopSettings is only called after a check', () => {
    const callers = sources('..').filter((f) => /getShopSettings\(/.test(readFileSync(f, 'utf8')));
    expect(callers).toEqual([join(__dirname, '(signed-in)/settings/page.tsx')]);
    const source = readFileSync(callers[0]!, 'utf8');
    expect(source.indexOf("openAdminPage('settings.edit')")).toBeLessThan(source.indexOf('getShopSettings('));
  });

  it.each(pages)('%s checks on the server', (file) => {
    expect(readFileSync(file, 'utf8')).toMatch(/await (openAdminPage\(|requireStep\(|leaveSignIn\()/);
  });

  it('every file of server actions checks on the server', () => {
    const actions = sources('.').filter((f) => f.endsWith('actions.ts'));
    expect(actions.length).toBeGreaterThanOrEqual(7);
    for (const file of actions) {
      expect(readFileSync(file, 'utf8')).toMatch(/^'use server';/);
      expect(readFileSync(file, 'utf8')).toMatch(/openAdminAction\(|openAdminSave(As)?\(|requireStep\(/);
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

describe('home with price requests', () => {
  const asked = {
    id: 'p1',
    targetType: 'size_price' as const,
    targetId: 's1',
    name: 'Toe ring',
    product: { id: 'pr1', code: 'TR-1' },
    target: 'Size 6',
    before: null,
    after: null,
    waitingPieces: 0,
    requestedBy: { id: 'u2', name: 'Meena' },
    createdAt: new Date('2026-12-01T09:30:00Z'),
    stale: true,
    nameTaken: false,
  };

  it('still opens when a request has no readable price', async () => {
    m.openAdminPage.mockResolvedValue({ allowed: true, viewer: owner });
    m.readGuide.mockResolvedValue({ ok: false });
    m.listPendingRequests.mockResolvedValue({ ok: true, requests: [asked] });
    render(await HomePage());
    expect(screen.getByText(/The requested price cannot be read/)).toBeInTheDocument();
    expect(screen.getByText(/Product code TR-1/)).toBeInTheDocument();
  });
});
