import { getConfig } from '@argiva/config';
import { NextResponse, type NextRequest } from 'next/server';
import { contentSecurityPolicy, DEV_SOCKETS, isPreviewFramePath, isPreviewPath, previewHeaders, uploadOrigin } from './security-headers';
import { sessionCookies } from './server/auth/session-cookie';
import { EDGE_HEADER, edgeGateRefuses } from './server/edge-gate';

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
  // Nothing may reach the site except through the Cloudflare Worker. There is no prefetch
  // exemption here: a direct caller must not get past by sending a prefetch header.
  if (edgeGateRefuses({ pathname: request.nextUrl.pathname, header: request.headers.get(EDGE_HEADER), secret: getConfig().edgeSecret })) {
    return new NextResponse('Forbidden', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  }
  const { pathname } = request.nextUrl;
  const frame = isPreviewFramePath(pathname);
  // The shop page of a preview belongs inside its band page. A browser that opens it as a page of its
  // own says so, and is sent to the band page, which makes the person sign in if they must.
  if (frame && request.headers.get('sec-fetch-dest') === 'document') {
    const band = request.nextUrl.clone();
    band.pathname = pathname.slice(0, -'/frame'.length);
    const redirect = NextResponse.redirect(band, 307);
    for (const { key, value } of previewHeaders) redirect.headers.set(key, value);
    return redirect;
  }
  // A preview keeps its policy however the request names itself.
  const admin = isAdminRequest(request);
  if (!admin && !isPreviewPath(pathname)) return NextResponse.next();
  const response = NextResponse.next();
  // Scripts on the admin may connect to this site and to the photo storage, and nowhere else. It
  // depends on the settings of the running site, so it is set here and not at build time.
  const { storage, appEnv } = getConfig();
  const origin = uploadOrigin(storage);
  // On a developer's computer the dev server's hot reload also connects.
  response.headers.set(
    'Content-Security-Policy',
    contentSecurityPolicy([...(origin ? [origin] : []), ...(appEnv === 'local' ? DEV_SOCKETS : [])], frame ? "'self'" : "'none'"),
  );
  // Set here, not in next.config, whose addresses are matched whatever their case: this is the one
  // address, to the letter, that says anything but DENY.
  if (frame) response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  if (!admin) return response;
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

/**
 * The admin-only behaviour (content security policy, cookie refresh) applies to /admin and
 * everything under it, and /api/admin/, except the photo route, which checks the session itself. The photo route
 * still passes through the edge gate above, so Next buffers its PUT upload bodies in the proxy up
 * to the proxy body limit (10 MiB by default; larger bodies are truncated). That is acceptable:
 * PUT uploads exist only with the local storage driver (online, uploads go straight to R2), and
 * MAX_PHOTO_BYTES equals that limit (next-config.test.ts pins it). Links fetched in advance are
 * not the person doing something, so they are left alone too.
 */
export function isAdminRequest(request: NextRequest): boolean {
  const { pathname } = request.nextUrl;
  if (pathname !== '/admin' && !pathname.startsWith('/admin/') && !pathname.startsWith('/api/admin/')) return false;
  if (pathname === '/admin/photo-files' || pathname.startsWith('/admin/photo-files/')) return false;
  if (request.headers.has('next-router-prefetch')) return false;
  return request.headers.get('purpose') !== 'prefetch';
}

// Next reads this at build time, so it is written out in full. It covers everything except the
// two routes the hosting platform's health checks call directly.
export const config = {
  matcher: ['/((?!api/health$|api/ready$).*)'],
};
