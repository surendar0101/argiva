import { factsOf, type CheckAnswer } from '../../../../../modules/products/preview/facts';
import { openAdminSave } from '../../../../../server/admin/open-admin';
import { getPreviewPage } from '../../../../../server/admin/preview';

/**
 * What a preview's band asks when the person comes back to it. It only reads. A plain address and not
 * a page read, because a page read sends an ended sign-in to the sign-in screen, which the preview's
 * band must say instead. Another site cannot read the answer: there is no CORS here.
 */
export const dynamic = 'force-dynamic';

const answer = (body: CheckAnswer) => Response.json(body, { headers: { 'cache-control': 'private, no-store' } });

export async function GET(request: Request): Promise<Response> {
  try {
    const gate = await openAdminSave('products.view');
    if (!gate.allowed) return answer({ status: gate.answer.status === 'signed_out' ? 'signed_out' : 'forbidden' });
    const id = new URL(request.url).searchParams.get('id') ?? '';
    const read = await getPreviewPage(gate.viewer, id, { waiting: false });
    if (read.ok) return answer({ status: 'ok', facts: factsOf(read) });
    return answer({ status: read.reason === 'not_found' ? 'not_found' : 'forbidden' });
  } catch {
    return new Response(null, { status: 503, headers: { 'cache-control': 'private, no-store' } });
  }
}
