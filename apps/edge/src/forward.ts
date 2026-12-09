export interface EdgeEnv {
  ORIGIN_URL: string;
  PUBLIC_HOST: string;
  EDGE_SHARED_SECRET: string;
}

const REQUIRED = ['EDGE_SHARED_SECRET', 'ORIGIN_URL', 'PUBLIC_HOST'] as const;
// Headers the visitor must not control: the Worker sets its own, the rest are dropped.
const STRIPPED = [
  'host',
  'forwarded',
  'x-real-ip',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-forwarded-for',
  'x-argiva-edge',
];
// How long to wait for the origin's response headers (a slow Cloud Run start). Bodies are not cut off.
const ORIGIN_TIMEOUT_MS = 30_000;

function plain(status: number, message: string): Response {
  return new Response(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

async function sendWithTimeout(send: typeof fetch, target: URL, init: RequestInit): Promise<Response> {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      abort.abort();
      reject(new Error('origin timed out'));
    }, ORIGIN_TIMEOUT_MS);
  });
  try {
    return await Promise.race([send(target, { ...init, signal: abort.signal }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function forwardRequest(
  request: Request,
  env: EdgeEnv,
  send: typeof fetch = fetch,
): Promise<Response> {
  for (const name of REQUIRED) {
    if (!env[name]) return plain(500, `Edge is not configured: ${name} is missing.`);
  }
  let origin: URL;
  try {
    origin = new URL(env.ORIGIN_URL);
  } catch {
    return plain(500, 'Edge is not configured: ORIGIN_URL is not a valid URL.');
  }

  const publicHost = env.PUBLIC_HOST.toLowerCase();
  const incoming = new URL(request.url);
  if (incoming.host !== publicHost || incoming.protocol !== 'https:') {
    return Response.redirect(`https://${publicHost}${incoming.pathname}${incoming.search}`, 308);
  }

  const target = new URL(`${incoming.pathname}${incoming.search}`, origin);
  const headers = new Headers(request.headers);
  for (const name of STRIPPED) headers.delete(name);
  headers.set('x-forwarded-host', publicHost);
  headers.set('x-forwarded-proto', 'https');
  headers.set('x-argiva-edge', env.EDGE_SHARED_SECRET);
  const client = request.headers.get('cf-connecting-ip');
  if (client) headers.set('x-forwarded-for', client);

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  const init: RequestInit & { duplex?: 'half' } = {
    method: request.method,
    headers,
    redirect: 'manual',
    // Never cached at the edge: pages and cookies are per visitor.
    cache: 'no-store',
    ...(hasBody ? { body: request.body, duplex: 'half' as const } : {}),
  };

  try {
    return await sendWithTimeout(send, target, init);
  } catch {
    return plain(502, 'The site is temporarily unavailable. Please try again shortly.');
  }
}
