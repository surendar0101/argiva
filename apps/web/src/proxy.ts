import { getConfig } from '@argiva/config';
import { NextResponse, type NextRequest } from 'next/server';
import { contentSecurityPolicy, DEV_SOCKETS, uploadOrigin } from './security-headers';
import { sessionCookies } from './server/auth/session-cookie';

/**
 * Keeps someone who is only browsing the admin signed in. Pages cannot set cookies while they
 * render, so without this the browser would drop the cookie 30 minutes after sign-in even though
 * the database session keeps moving forward.
 *
 * It only sends back the session cookie that arrived, with a fresh 30-minute life. It reads no
 * database and grants nothing: whether the session is still good is decided on every request by
 * the access guard, from the database. Form posts are left alone (server actions set their own
 * cookies, and signing out must stay signed out).
 */
export function proxy(request: NextRequest): NextResponse {
  const response = NextResponse.next();
  // Scripts on the admin may connect to this site and to the photo storage, and nowhere else. It
  // depends on the settings of the running site, so it is set here and not at build time.
  const { storage, appEnv } = getConfig();
  const origin = uploadOrigin(storage);
  // On a developer's computer the dev server's hot reload also connects.
  response.headers.set('Content-Security-Policy', contentSecurityPolicy([...(origin ? [origin] : []), ...(appEnv === 'local' ? DEV_SOCKETS : [])]));
  if (request.method !== 'GET' && request.method !== 'HEAD') return response;
  const { sessionToken, dontRememberToken } = sessionCookies(getConfig().baseUrl);
  const value = request.cookies.get(sessionToken.name)?.value;
  // "Do not remember me" cookies end with the browser; they keep that.
  if (!value || request.cookies.has(dontRememberToken.name)) return response;
  const { path, httpOnly, secure, maxAge } = sessionToken.attributes;
  response.cookies.set(sessionToken.name, value, {
    ...(path ? { path } : {}),
    ...(httpOnly === undefined ? {} : { httpOnly }),
    ...(secure === undefined ? {} : { secure }),
    ...(maxAge === undefined ? {} : { maxAge }),
    sameSite: 'lax',
  });
  return response;
}

// Next reads this at build time, so it is written out in full.
export const config = {
  matcher: [
    {
      source: '/admin',
      // Links fetched in advance are not the person doing something.
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
    {
      // Everything under /admin except the photo route, which checks the session itself and passes
      // on the refreshed cookie, and whose uploads must not be held in memory by the proxy.
      source: '/admin/((?!photo-files(?:/|$)).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
