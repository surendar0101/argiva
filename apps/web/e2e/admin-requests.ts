/**
 * Requests made straight to the server actions, as the browser tests send them: the Owner's own
 * request is caught on its way out and then sent by other people, exactly as the page would send it.
 */
import type { Locator, Page } from '@playwright/test';
import { expect, signIn, submitSignIn } from './admin-fixtures';
import type { TestPerson } from './test-people';

export interface CapturedAction {
  url: string;
  headers: Record<string, string>;
  body: Buffer;
}

/** The server action request that `trigger` (a button to press, or a step to take) sends. It is stopped before it leaves. */
export async function captureAction(page: Page, trigger: Locator | (() => Promise<void>)): Promise<CapturedAction> {
  if (typeof trigger !== 'function') await expect(trigger).toBeEnabled();
  let captured: CapturedAction | undefined;
  await page.route('**/admin**', async (route) => {
    const request = route.request();
    const headers = await request.allHeaders();
    if (request.method() !== 'POST' || !headers['next-action']) return route.continue();
    // The sender brings their own cookies and address.
    const kept = Object.entries(headers).filter(
      ([name]) => !name.startsWith(':') && !['cookie', 'content-length', 'host', 'x-forwarded-for'].includes(name),
    );
    captured = { url: request.url(), headers: Object.fromEntries(kept), body: request.postDataBuffer()! };
    return route.abort();
  });
  await (typeof trigger === 'function' ? trigger() : trigger.click());
  await expect.poll(() => captured?.body.length ?? 0).toBeGreaterThan(0);
  // The page may still be fetching other things (links read in advance), each held by the handler
  // above until its headers are read. Wait for those: plain `unroute` lets them go at once, and the
  // handler's own `continue` then fails the test with "Route is already handled".
  await page.unrouteAll({ behavior: 'wait' });
  return captured!;
}

/** Sends the caught request with this browser's cookies. */
export async function send(as: Page, action: CapturedAction) {
  const response = await as.request.post(action.url, {
    headers: { ...action.headers, origin: new URL(action.url).origin },
    data: action.body,
    maxRedirects: 0,
  });
  return { status: response.status(), redirect: response.headers()['x-action-redirect'], text: await response.text() };
}

export interface Senders {
  /** Signed in fully, but their role may not do this. */
  wrongRoles: { who: string; page: Page }[];
  /** A person whose role may do this, signed in with the password only. */
  withoutCode: Page;
  /** Nobody signed in. */
  stranger: Page;
}

export async function expectRefused(
  action: CapturedAction,
  senders: Senders,
  unchanged: () => Promise<void>,
  message = 'Your role does not allow this.',
) {
  for (const { who, page } of senders.wrongRoles) {
    const answer = await send(page, action);
    expect(answer.status, who).toBe(200);
    expect(answer.text, who).toContain(message);
    await unchanged();
  }
  const half = await send(senders.withoutCode, action);
  await unchanged();
  expect(half.redirect, 'without the code step').toMatch(/^\/admin\/code(;|$)/);
  const none = await send(senders.stranger, action);
  expect(none.redirect, 'signed out').toMatch(/^\/admin\/sign-in(;|$)/);
  await unchanged();
}

export async function signedIn(openBrowser: () => Promise<Page>, person: TestPerson) {
  const page = await openBrowser();
  await signIn(page, person);
  return page;
}

/**
 * The same Owner in a second browser that has not entered a code. Where the screens send them is
 * left to the sign-in tests; here only the answer to the request counts.
 */
export async function passwordOnly(openBrowser: () => Promise<Page>, person: TestPerson) {
  const page = await openBrowser();
  await submitSignIn(page, person.email, person.password);
  await expect(page).not.toHaveURL(/sign-in/);
  return page;
}

