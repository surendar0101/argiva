import { forwardRequest, type EdgeEnv } from './forward';

export interface SiteEnv extends Partial<EdgeEnv> {
  /** Only exactly `open` shows the shop. Anything else, or nothing, shows the coming-soon page. */
  SITE_MODE?: string | undefined;
  INSTAGRAM_URL?: string;
  SUPPORT_EMAIL?: string;
}

// Colours are the quiet-luxury theme's (packages/design-tokens): page, text, muted text, accent.
const STYLE = `
:root{--page:#F8F9F8;--text:#1D2422;--muted:#4C5753;--accent:#2F3B5E}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;padding:2rem 1.25rem;background:var(--page);color:var(--text);font:1.0625rem/1.6 system-ui,sans-serif;text-align:center}
main{max-width:34rem}
h1,.tagline,.soon{font-family:Georgia,serif;font-weight:400;margin:0}
h1{font-size:clamp(2rem,9vw,3.25rem);line-height:1.2;letter-spacing:.06em}
.tagline{margin-top:.75rem;font-size:1.25rem}
.lead{margin:2rem 0;color:var(--muted)}
.soon{font-size:1.5rem;color:var(--accent)}
ul{list-style:none;margin:2rem 0 0;padding:0}
a{display:inline-block;padding:.625rem;color:var(--accent);text-underline-offset:.2em;overflow-wrap:anywhere}
a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
`;

const COMMON_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'strict-transport-security': 'max-age=63072000; includeSubDomains',
  'content-security-policy':
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (text: string) => text.replace(/[&<>"]/g, (c) => ESCAPES[c]!);

function page({ INSTAGRAM_URL, SUPPORT_EMAIL }: SiteEnv): string {
  const links = [
    INSTAGRAM_URL ? `<li><a href="${escape(INSTAGRAM_URL)}">Instagram</a></li>` : '',
    SUPPORT_EMAIL ? `<li><a href="mailto:${escape(SUPPORT_EMAIL)}">${escape(SUPPORT_EMAIL)}</a></li>` : '',
  ].join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ARGIVA Silvers | Coming soon</title>
<meta name="description" content="Modern Silver. Timeless Stories.">
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>ARGIVA Silvers</h1>
<p class="tagline">Modern Silver. Timeless Stories.</p>
<p class="lead">A family legacy, carried forward with a modern touch.</p>
<p class="soon">Coming soon</p>
${links ? `<ul>${links}</ul>` : ''}
</main>
</body>
</html>
`;
}

function answer(status: number, type: string, body: string | null, extra: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { ...COMMON_HEADERS, 'content-type': `${type}; charset=utf-8`, ...extra } });
}

function comingSoon(request: Request, env: SiteEnv): Response {
  if (!env.PUBLIC_HOST) return answer(500, 'text/plain', 'Edge is not configured: PUBLIC_HOST is missing.');
  const home = `https://${env.PUBLIC_HOST.toLowerCase()}/`;
  const url = new URL(request.url);
  if (`${url.origin}/` !== home) return answer(308, 'text/plain', null, { location: home });
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return answer(405, 'text/plain', 'Method not allowed', { allow: 'GET, HEAD' });
  }
  const body = (text: string) => (request.method === 'HEAD' ? null : text);
  if (url.pathname === '/robots.txt') return answer(200, 'text/plain', body('User-agent: *\nAllow: /\n'));
  if (url.pathname !== '/') return answer(302, 'text/plain', null, { location: home });
  return answer(200, 'text/html', body(page(env)));
}

export function handleRequest(request: Request, env: SiteEnv, send: typeof fetch = fetch): Promise<Response> {
  // forwardRequest itself refuses a request when one of its settings is missing.
  if (env.SITE_MODE === 'open') return forwardRequest(request, env as EdgeEnv, send);
  return Promise.resolve(comingSoon(request, env));
}
