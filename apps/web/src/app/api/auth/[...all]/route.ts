import { getAuth } from '../../../../server/auth/auth';

// Better Auth's endpoints (/api/auth/*). Built on first request, never at build time.
export const dynamic = 'force-dynamic';

function handle(request: Request): Promise<Response> {
  return getAuth().handler(request);
}

export { handle as GET, handle as POST };
