// Staff-only photos: GET serves a stored size of a recorded photo; PUT receives an upload into the
// local folder on a developer's computer (online, uploads go straight to Cloudflare R2 instead).
import { receiveLocalUpload, servePhotoFile } from '../../../../server/photos/photo-files';

export const dynamic = 'force-dynamic';

type Context = RouteContext<'/admin/photo-files/[...key]'>;

export async function GET(request: Request, context: Context): Promise<Response> {
  const { key } = await context.params;
  return servePhotoFile(request, key.join('/'));
}

export async function PUT(request: Request, context: Context): Promise<Response> {
  const { key } = await context.params;
  return receiveLocalUpload(request, key.join('/'));
}
