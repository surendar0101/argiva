import { getConfig } from '@argiva/config';
import { openAdminSave } from '../../../../../server/admin/open-admin';
import { saveProductField, type FieldSave } from '../../../../../server/admin/product-fields';
import { getAuth } from '../../../../../server/auth/auth';

/**
 * Saving one field of a product. It has an address of its own and is not a server action: Next runs
 * server actions one after another, so one that hangs would hold up every other, even signing out.
 * It has to make for itself the checks an action gets for free, so it takes only JSON sent by this
 * site's own pages.
 */
export const dynamic = 'force-dynamic';

/** Room for the value a person started from and the one they typed, at their longest. */
const MAX_BYTES = 64 * 1024;
const HEADERS = { 'cache-control': 'private, no-store' };

/** A refusal says nothing beyond its number. */
const refuse = (status: number) => new Response(null, { status, headers: HEADERS });
const answer = (body: object) => Response.json(body, { headers: HEADERS });

/**
 * Sent by a page of this site: browsers set both headers themselves, and a page cannot forge them.
 * The origin is always needed. Older iPhones do not send the second one, so only a wrong one is refused.
 */
function fromThisSite(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  return request.headers.get('origin') === new URL(getConfig().baseUrl).origin && (site === null || site === 'same-origin');
}

/** The body as text, or null when it is larger than allowed, without reading the rest of it. */
async function smallBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

function parsed(body: string): FieldSave | null {
  try {
    const input = JSON.parse(body) as FieldSave;
    if (!input || typeof input !== 'object' || typeof input.person !== 'string') return null;
    // Only what a save is made of goes on.
    const { person, productId, field, base, value, token, seenVersion } = input;
    return { person, productId, field, base, value, token, seenVersion };
  } catch {
    return null;
  }
}

/** Who is signed in, whatever their role and step; null when nobody is. */
async function signedIn(request: Request): Promise<string | null> {
  const session = await getAuth().api.getSession({ headers: request.headers });
  return session?.user.id ?? null;
}

/**
 * One field, saved as the person types. It answers instead of redirecting (see `openAdminSave`).
 *
 * It refreshes nothing: redrawing the whole admin after every autosave would read every screen again
 * while the person types. The page refreshes on leaving, and the list when the person comes back.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    if (!fromThisSite(request)) return refuse(403);
    if (request.headers.get('content-type')?.split(';')[0]!.trim().toLowerCase() !== 'application/json') return refuse(415);
    const body = await smallBody(request);
    if (body === null) return refuse(413);
    const input = parsed(body);
    if (!input) return refuse(400);
    const gate = await openAdminSave('products.edit');
    if (gate.allowed) return answer(await saveProductField(gate.viewer, input));
    // The page was opened by one person and another is signed in now: that is said first, so that the
    // page hides what it holds, and nothing is said about what the other person may do.
    const who = await signedIn(request);
    return answer(who !== null && who !== input.person ? { status: 'other_person' } : gate.answer);
  } catch {
    return refuse(503);
  }
}
