// Public photos of published products: GET /photos/<productId>/<photo>/<width>.webp. Staff-only
// photos are at /admin/photo-files.
import { publicPhotoKey, servePublicPhoto } from '../../../server/photos/public-photo';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: RouteContext<'/photos/[...key]'>): Promise<Response> {
  const { key } = await context.params;
  return servePublicPhoto(publicPhotoKey(key));
}
