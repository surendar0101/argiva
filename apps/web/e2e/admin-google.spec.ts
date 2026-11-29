/**
 * Google sign-in as far as it can be tried without real Google credentials. Google is never
 * contacted. Who Google may sign in (only an added, active person with a verified email) is
 * covered by the integration tests with a stand-in for Google.
 */
import type { Page } from '@playwright/test';
import { alertMessage, expect, heading, test } from './admin-fixtures';
import { E2E_GOOGLE, GOOGLE_URL } from './test-settings.mjs';

const button = (page: Page) => page.getByRole('button', { name: 'Sign in with Google' });
const PROBLEM = 'Google sign-in did not work. Sign in with your email and password, or ask the Owner for help.';

async function expectSignedOutWithMessage(page: Page) {
  await expect(page).toHaveURL(/\/admin\/sign-in\?problem=google$/);
  await expect(alertMessage(page)).toHaveText(PROBLEM);
  expect((await page.context().cookies()).filter((cookie) => cookie.name.includes('session_token'))).toEqual([]);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
}

test.describe('without Google settings', () => {
  test('there is no Google button, and asking for Google sign-in is refused', async ({ page, baseURL }) => {
    await page.goto('/admin/sign-in');
    await expect(heading(page, 'Sign in')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
    await expect(button(page)).toHaveCount(0);

    const asked = await page.request.post('/api/auth/sign-in/social', {
      headers: { origin: new URL(baseURL!).origin },
      data: { provider: 'google', callbackURL: '/admin' },
    });
    expect(asked.status()).toBe(404);
    expect(await asked.text()).not.toContain('accounts.google.com');
  });
});

test.describe('with stand-in Google settings', () => {
  test.use({ baseURL: GOOGLE_URL });

  test('the button goes to Google, and coming back refused signs nobody in', async ({ page }) => {
    // Nothing leaves this computer: Google's page is replaced, and anything else is stopped.
    let asked: URL | undefined;
    await page.context().route(
      (url) => url.hostname !== '127.0.0.1',
      (route) => {
        const url = new URL(route.request().url());
        if (url.hostname !== 'accounts.google.com') return route.abort();
        asked = url;
        return route.fulfill({ contentType: 'text/html', body: '<h1>Stand-in for Google</h1>' });
      },
    );
    await page.goto('/admin/sign-in');
    await button(page).click();
    await expect(heading(page, 'Stand-in for Google')).toBeVisible();
    expect(asked!.searchParams.get('client_id')).toBe(E2E_GOOGLE.clientId);
    expect(asked!.searchParams.get('redirect_uri')).toBe(`${GOOGLE_URL}/api/auth/callback/google`);
    expect(asked!.href).not.toContain(E2E_GOOGLE.clientSecret);

    // As Google does when the person is not allowed through, or cancels.
    const state = asked!.searchParams.get('state')!;
    await page.goto(`/api/auth/callback/google?error=access_denied&state=${encodeURIComponent(state)}`);
    await expectSignedOutWithMessage(page);
  });

  test('a made-up answer from Google signs nobody in', async ({ page }) => {
    await page.goto('/api/auth/callback/google?code=made-up&state=made-up');
    await expectSignedOutWithMessage(page);
  });
});
