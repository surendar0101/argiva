/**
 * Every listed admin screen in both modes: no accessibility violation, no sideways scroll, controls
 * big enough to tap, and nothing behind the phone's bottom bar. A screenshot of each is kept in the
 * test's output folder. The phone project measures at 390 px wide, the desktop project at 1280 px.
 * A new screen is one more row in SCREENS.
 */
import type { Locator, Page } from '@playwright/test';
import { accessible, alertMessage, expect, expectEndClearOfBar, signIn, signInWithoutCode, submitSignIn, test } from './admin-fixtures';
import { removeSeeded } from './admin-modes-cleanup';
import { seedProducts, type SeededProducts } from './admin-modes-products';
import { makeHistory, seedLists, seedPeople, seedPricing } from './admin-modes-screens';
import { addOwnPerson, type TestDatabase, type TestPerson } from './test-people';

const KEY = 'argiva.admin.mode';
const DESKTOP = { width: 1280, height: 900 };

type Arrive = (page: Page, db: TestDatabase, openBrowser: () => Promise<Page>) => Promise<unknown>;

const signedOut: Arrive = (page) => page.goto('/admin/sign-in');
/** A new person of this kind, signed in as far as the password takes them. */
const stoppedAt = (options: Parameters<typeof addOwnPerson>[2], path: string): Arrive => async (page, db) => {
  const person = await addOwnPerson(db, 'manager', options);
  await submitSignIn(page, person.email, person.password);
  await expect(page).toHaveURL(path);
};
const atCode: Arrive = async (page, db) => signInWithoutCode(page, await addOwnPerson(db, 'owner'));
const failedSignIn: Arrive = async (page, db) => {
  const person = await addOwnPerson(db, 'manager');
  await submitSignIn(page, person.email, `${person.password}-wrong`);
  await expect(alertMessage(page)).toHaveText('That email or password is not right.');
};
const atBackupCode: Arrive = async (page, db, openBrowser) => {
  await atCode(page, db, openBrowser);
  await page.getByRole('button', { name: 'Use a backup code instead' }).click();
  await expect(page.getByLabel('Backup code')).toBeFocused();
};
/** The second half of setting up an authenticator: the QR picture, the setup key and the backup codes. */
const atScan: Arrive = async (page, db) => {
  const person = await addOwnPerson(db, 'manager', { authenticator: false });
  await submitSignIn(page, person.email, person.password);
  await expect(page).toHaveURL('/admin/enrol');
  await page.getByLabel('Your password').fill(person.password);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Add ARGIVA to your app' })).toBeVisible();
};
/** An Owner on a signed-in screen. Today is where signing in already lands. */
const asOwner = (path: string): Arrive => async (page, db) => {
  const owner: TestPerson = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  if (path !== '/admin') await page.goto(path);
};

/** An Owner on a screen of the made-up products, then whatever a person commonly opens there. */
const withProducts =
  (path: (seeded: SeededProducts) => string, then?: (page: Page, seeded: SeededProducts) => Promise<unknown>): Arrive =>
  async (page, db, openBrowser) => {
    const seeded = await seedProducts(page, db, openBrowser);
    await page.goto(path(seeded), { waitUntil: 'networkidle' });
    await then?.(page, seeded);
  };
const step = (path: string) => (seeded: SeededProducts) => `/admin/products/${seeded.id}${path}`;
/** Opens the first closed part with these words. */
const open = (page: Page, words: RegExp) => page.locator('summary').filter({ hasText: words }).first().click();
/** Only this test's rows, one ticked, and the check before publishing open. */
const tickAndCheck = async (page: Page, { tag }: SeededProducts) => {
  // Rows other tests left may be ticked already, and they count even while hidden.
  const untick = page.getByRole('button', { name: 'Untick all shown' });
  if (await untick.isVisible()) await untick.click();
  await page.getByLabel('Search by name or code').fill(tag);
  await page.getByRole('checkbox', { name: /^Tick Modes/ }).first().check();
  await page.getByRole('button', { name: 'Publish 1 ticked price' }).click();
  await expect(page.getByRole('heading', { name: 'Check before publishing' })).toBeVisible();
};

/** Opens every closed part of the page. */
const openAll = (page: Page) => page.locator('main details > summary').evaluateAll((all) => all.forEach((one) => (one as HTMLElement).click()));

/** An Owner on a pricing screen of the made-up categories and templates. */
const withPricing =
  (path: (seeded: Awaited<ReturnType<typeof seedPricing>>) => string): Arrive =>
  async (page, db, openBrowser) => {
    const seeded = await seedPricing(db);
    await asOwner(path(seeded))(page, db, openBrowser);
    await page.waitForLoadState('networkidle');
    await openAll(page);
  };

/** An Owner in Practice, on the price calculator: GST ticked, a weight changed, one new price unticked. */
const practiceCalculator: Arrive = async (page, db, openBrowser) => {
  await asOwner('/admin/playground')(page, db, openBrowser);
  await page.getByRole('checkbox', { name: 'Add GST (practice)' }).check();
  await page.getByLabel('Weight (grams)').first().fill('30');
  await page.getByLabel('Weight (grams)').first().blur();
  await page.getByRole('region', { name: 'Practice publish list' }).getByRole('checkbox').first().uncheck();
  await open(page, /^How the new price is worked out/);
};
/** The same, on the Products tab, then one of its screens. */
const practiceProducts =
  (then: (page: Page) => Promise<unknown>): Arrive =>
  async (page, db, openBrowser) => {
    await asOwner('/admin/playground')(page, db, openBrowser);
    await page.getByRole('tab', { name: 'Products' }).click();
    await expect(page.getByRole('heading', { name: 'Practice products', exact: true })).toBeVisible();
    await then(page);
  };
const practiceScreen = (page: Page, name: string | RegExp) =>
  page.getByRole('navigation', { name: 'Practice products' }).getByRole('button', { name, exact: typeof name === 'string' }).click();

const PRODUCT = /^Modes ring /;

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Add a product' });
/** An Owner with Quick add open, and whatever is done there. */
const quickAdd =
  (then?: (page: Page) => Promise<unknown>, seed?: (db: TestDatabase) => Promise<unknown>): Arrive =>
  async (page, db, openBrowser) => {
    await seedPricing(db);
    await seed?.(db);
    await asOwner('/admin/products/new')(page, db, openBrowser);
    await page.waitForLoadState('networkidle');
    await then?.(page);
  };
const fillQuickAdd = async (page: Page) => {
  const within = sheet(page);
  await within.getByLabel('Choose').setInputFiles({ name: 'ring.png', mimeType: 'image/png', buffer: PICTURE });
  await within.getByLabel('Name', { exact: true }).fill('Plain toe ring');
  await within.getByLabel('Category', { exact: true }).selectOption({ index: 1 });
  await within.getByLabel('Silver', { exact: true }).selectOption({ index: 1 });
  await within.getByLabel('Price', { exact: true }).fill('1,240');
  await within.getByLabel('Description', { exact: true }).fill('A plain toe ring.');
  await expect(within.getByLabel('Code', { exact: true })).not.toHaveValue('');
};
/** A one-dot picture. */
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+P+/HgAFhAJ/wlseKgAAAABJRU5ErkJggg==', 'base64');

interface Screen {
  name: string;
  heading: string | RegExp;
  signedIn: boolean;
  arrive: Arrive;
  /** What the row is there to show; waited for before the screen is measured. */
  shows?: (page: Page) => Locator;
}

const stamp = (page: Page, tone: string, words: string | RegExp) => page.locator(`main li[data-tone="${tone}"]`).filter({ hasText: words }).first();
const ticked = (page: Page) => page.locator('main tr[data-ticked]').first();
const words = (text: string | RegExp) => (page: Page) => page.getByRole('main').getByText(text).first();

const SCREENS: Screen[] = [
  { name: 'sign-in', heading: 'Sign in', signedIn: false, arrive: signedOut },
  { name: 'change-password', heading: 'Choose a new password', signedIn: false, arrive: stoppedAt({ temporary: true }, '/admin/change-password') },
  { name: 'enrol', heading: 'Set up your authenticator', signedIn: false, arrive: stoppedAt({ authenticator: false }, '/admin/enrol') },
  { name: 'code', heading: 'Enter your code', signedIn: false, arrive: atCode },
  { name: 'sign-in-failed', heading: 'Sign in', signedIn: false, arrive: failedSignIn },
  { name: 'backup-code', heading: 'Enter your code', signedIn: false, arrive: atBackupCode },
  { name: 'enrol-scan', heading: 'Set up your authenticator', signedIn: false, arrive: atScan },
  { name: 'today', heading: 'Today', signedIn: true, arrive: asOwner('/admin') },
  { name: 'help', heading: 'Help', signedIn: true, arrive: asOwner('/admin/help') },
  { name: 'products', shows: (page) => page.locator('main [data-s="needs"]').filter({ visible: true }).first(), heading: 'Products', signedIn: true, arrive: withProducts(({ tag }) => `/admin/products?q=${tag}`) },
  { name: 'new-product', shows: (page) => sheet(page).getByLabel('Silver', { exact: true }), heading: 'Products', signedIn: true, arrive: quickAdd() },
  { name: 'new-product-filled', shows: (page) => sheet(page).getByText('1 of 5'), heading: 'Products', signedIn: true, arrive: quickAdd(fillQuickAdd) },
  {
    name: 'new-product-sizes', shows: (page) => sheet(page).getByLabel(/^Price of size/).first(), heading: 'Products', signedIn: true,
    arrive: quickAdd(async (page) => {
      await fillQuickAdd(page);
      await sheet(page).getByRole('button', { name: /^Modes rings / }).first().click();
      await sheet(page).getByRole('checkbox', { name: /^Make size/ }).first().check();
      await sheet(page).getByText('More details').click();
      await sheet(page).getByRole('button', { name: 'Work it out from the weight' }).click();
    }, seedLists),
  },
  {
    name: 'new-product-editor', shows: (page) => sheet(page).getByRole('button', { name: 'Save draft', exact: true }), heading: 'Products', signedIn: true,
    arrive: async (page, db) => {
      await signIn(page, await addOwnPerson(db, 'catalog_editor'));
      await page.goto('/admin/products/new', { waitUntil: 'networkidle' });
    },
  },
  {
    name: 'new-product-keep', shows: (page) => page.getByRole('dialog', { name: 'Keep this as a draft?' }), heading: 'Products', signedIn: true,
    arrive: quickAdd(async (page) => {
      await sheet(page).getByLabel('Name', { exact: true }).fill('Plain toe ring');
      await sheet(page).getByRole('button', { name: 'Close' }).click();
    }),
  },
  { name: 'product-details', shows: (page) => page.getByLabel('Category', { exact: true }), heading: PRODUCT, signedIn: true, arrive: withProducts(step('')) },
  { name: 'product-photos', shows: (page) => page.locator('main details[open]').getByLabel('Choose'), heading: PRODUCT, signedIn: true, arrive: withProducts(step(''), (page) => open(page, /^Photos of/)) },
  { name: 'product-sizes', shows: words(/Withdrawn$/), heading: PRODUCT, signedIn: true, arrive: withProducts(step(''), (page) => open(page, /^Change the weight of/)) },
  {
    name: 'product-price', shows: words(/is waiting for the Owner/),
    heading: PRODUCT,
    signedIn: true,
    arrive: withProducts(step('/price'), async (page) => {
      await open(page, /^Change the offer/);
      await open(page, /^Charges for .* only/);
      await open(page, /^Add an offer/);
    }),
  },
  { name: 'prices-review', shows: ticked, heading: 'Prices', signedIn: true, arrive: withProducts(() => '/admin/prices', tickAndCheck) },
  {
    name: 'prices-many', shows: ticked,
    heading: 'Prices',
    signedIn: true,
    arrive: withProducts(() => '/admin/prices?tab=many', async (page, seeded) => {
      await page.getByLabel('Amount').fill('10');
      await page.getByLabel('In', { exact: true }).selectOption('percent');
      await tickAndCheck(page, seeded);
    }),
  },
  { name: 'categories', shows: (page) => stamp(page, 'off', 'Deactivated'), heading: 'Categories', signedIn: true, arrive: withPricing(() => '/admin/categories') },
  { name: 'category-one', shows: (page) => page.getByRole('button', { name: 'Save category' }), heading: /^Modes plain /, signedIn: true, arrive: withPricing(({ category }) => `/admin/categories/${category}`) },
  { name: 'category-new', shows: (page) => page.getByRole('button', { name: 'Save category' }), heading: 'Add a category', signedIn: true, arrive: withPricing(() => '/admin/categories/new') },
  { name: 'templates', shows: (page) => stamp(page, 'off', 'Deactivated'), heading: 'Charge templates', signedIn: true, arrive: withPricing(() => '/admin/categories/templates') },
  { name: 'template-one', shows: (page) => page.getByRole('button', { name: 'Save template' }), heading: /^Modes charges /, signedIn: true, arrive: withPricing(({ template }) => `/admin/categories/templates/${template}`) },
  {
    name: 'lists', shows: (page) => page.getByRole('heading', { name: /^Modes rings / }).first(),
    heading: 'Size lists and tags',
    signedIn: true,
    arrive: async (page, db, openBrowser) => {
      await seedLists(db);
      await asOwner('/admin/lists')(page, db, openBrowser);
    },
  },
  {
    name: 'history', shows: words(/changed the category .*Modes history/),
    heading: 'History',
    signedIn: true,
    arrive: async (page, db) => {
      await makeHistory(page, db);
      await page.goto('/admin/history', { waitUntil: 'networkidle' });
    },
  },
  { name: 'practice-calculator', shows: words(/^Practice publish list$/), heading: 'Practice', signedIn: true, arrive: practiceCalculator },
  { name: 'practice-products', shows: words(/Change the silver rate, charges, rounding and GST/), heading: 'Practice', signedIn: true, arrive: practiceProducts((page) => open(page, /can and cannot do$/)) },
  {
    name: 'practice-price', shows: (page) => page.getByRole('button', { name: 'Save price for Size 12' }),
    heading: 'Practice',
    signedIn: true,
    arrive: practiceProducts(async (page) => {
      await page.getByRole('button', { name: 'Practice toe ring' }).click();
      await page.getByRole('button', { name: '4 Price' }).click();
    }),
  },
  {
    name: 'practice-prices', shows: (page) => page.getByRole('heading', { name: 'Check before publishing' }),
    heading: 'Practice',
    signedIn: true,
    arrive: practiceProducts(async (page) => {
      await practiceScreen(page, 'Silver and settings');
      const category = page.locator('details').filter({ hasText: 'Change “Practice 92.5”' });
      await category.getByText('Change “Practice 92.5”').click();
      await category.getByLabel('Silver rate per gram (rupees)').fill('120');
      await category.getByRole('button', { name: 'Save category' }).click();
      await expect(page.getByText('Saved. Saved prices do not change by themselves.').first()).toBeVisible();
      await practiceScreen(page, 'Prices');
      await page.getByRole('button', { name: /^Publish \d+ ticked price/ }).click();
      await expect(page.getByRole('heading', { name: 'Check before publishing' })).toBeVisible();
    }),
  },
  { name: 'practice-values', shows: (page) => page.getByRole('button', { name: 'Save rounding and GST' }), heading: 'Practice', signedIn: true, arrive: practiceProducts(async (page) => {
      await practiceScreen(page, 'Silver and settings');
      await open(page, /^Change “Practice 92.5”/);
    }),
  },
  { name: 'practice-lists', shows: (page) => page.getByRole('button', { name: 'Add size list' }), heading: 'Practice', signedIn: true, arrive: practiceProducts((page) => practiceScreen(page, 'Size lists and tags')) },
  { name: 'settings', shows: (page) => page.getByRole('button', { name: 'Save settings' }), heading: 'Settings', signedIn: true, arrive: asOwner('/admin/settings') },
  {
    name: 'people', shows: (page) => page.getByRole('group').filter({ hasText: 'Are you sure' }),
    heading: 'People',
    signedIn: true,
    arrive: async (page, db, openBrowser) => {
      const { temporary } = await seedPeople(db);
      await asOwner('/admin/staff')(page, db, openBrowser);
      await page.waitForLoadState('networkidle');
      // A person added here, so the temporary password is on screen, and one question left open.
      const tag = temporary.id.slice(0, 8);
      await page.getByLabel('Name', { exact: true }).fill(`Modes new ${tag}`);
      await page.getByLabel('Email', { exact: true }).fill(`modes-new-${tag}-${Date.now()}@e2e.argiva.test`);
      await page.getByRole('button', { name: 'Add person' }).click();
      await expect(page.getByRole('heading', { name: /^Temporary password for/ })).toBeVisible();
      await page.getByRole('button', { name: `Reset password for ${temporary.name}` }).click();
      await expect(page.getByRole('group').filter({ hasText: 'Are you sure' })).toBeVisible();
    },
  },
];

/**
 * The visible controls less than 44 px high or wide. A checkbox or radio is measured with its label,
 * which is what is tapped. Two kinds are left out:
 * - a link inside a sentence (WCAG 2.5.8 "inline"): drawn as text (display: inline) beside words of its
 *   own parent, so its height is that line's. A link that is a block, or alone in its parent, is measured;
 * - a control placed wholly above the page until it has the focus (the skip link).
 */
const smallControls = (page: Page) =>
  page.evaluate(() => {
    const controls = document.querySelectorAll<HTMLElement>('a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"]');
    const inSentence = (element: HTMLElement) => {
      if (element.tagName !== 'A' || getComputedStyle(element).display !== 'inline') return false;
      return [...element.parentElement!.childNodes].some((node) => node.nodeType === 3 && /\p{L}{2}/u.test(node.textContent ?? ''));
    };
    return [...controls].flatMap((element) => {
      const tapped = element.matches('input[type="checkbox"], input[type="radio"]') ? (element.closest('label') ?? element) : element;
      const { width, height, bottom } = tapped.getBoundingClientRect();
      if (!element.checkVisibility({ visibilityProperty: true }) || (width === 0 && height === 0)) return [];
      if (bottom + window.scrollY <= 0 || inSentence(element)) return [];
      // Half a pixel of rounding is not a smaller target.
      return width >= 43.5 && height >= 43.5 ? [] : [`${element.tagName} "${element.textContent?.trim() || element.getAttribute('name')}" ${Math.round(width)}x${Math.round(height)}`];
    });
  });

// Signing in, the screen's forms, a full-page picture and the checks are more than the usual limit on a slow machine.
test.slow();

// What a row seeded goes with the test, so nothing of it stays for the shop, Today or other tests.
test.afterEach(removeSeeded);

for (const screen of SCREENS) {
  for (const mode of ['light', 'dark'] as const) {
    test(`${screen.name} in ${mode}`, async ({ page, db, openBrowser }, testInfo) => {
      const phone = testInfo.project.name === 'phone';
      if (!phone) await page.setViewportSize(DESKTOP);
      // Kept before the app runs, so the screen is drawn in this mode from the start.
      await page.addInitScript(([key, value]) => localStorage.setItem(key!, value!), [KEY, mode]);
      await screen.arrive(page, db, openBrowser);
      await expect(page.getByRole('heading', { level: 1, name: screen.heading, exact: true })).toBeVisible();
      if (screen.shows) await expect(screen.shows(page)).toBeVisible();
      await expect(page.locator('[data-admin-mode]')).toHaveAttribute('data-admin-mode', mode);

      // The picture is of the quiet page, with nothing still loading.
      await page.waitForLoadState('networkidle');
      // From the top with the pointer out of the way, or a sticky part and a hover are drawn part way down.
      await page.mouse.move(0, 0);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: testInfo.outputPath(`${screen.name}-${mode}-${phone ? 390 : DESKTOP.width}.png`), fullPage: true, style: '[data-frame="bar"] { position: static !important; }' });
      await accessible(page);
      expect(await smallControls(page)).toEqual([]);
      // With a sheet open the bar is behind it.
      if (phone && screen.signedIn && !(await page.getByRole('dialog').count())) await expectEndClearOfBar(page);
    });
  }
}
