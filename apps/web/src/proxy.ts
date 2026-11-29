import { getConfig } from '@argiva/config';
import { NextResponse, type NextRequest } from 'next/server';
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

export const config = {
  matcher: [
    {
      // /admin and everything under it.
      source: '/admin/:path*',
      // Links fetched in advance are not the person doing something.
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
