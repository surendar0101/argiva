import { createHash, timingSafeEqual } from 'node:crypto';

/** The header the Cloudflare Worker adds to every request it forwards. */
export const EDGE_HEADER = 'x-argiva-edge';

// The hosting platform's health checks call these directly, so they stay open.
const OPEN_PATHS = new Set(['/api/health', '/api/ready']);

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/**
 * True when the request must be refused: a secret is set and the request did not carry it.
 * Digests are compared so the lengths always match and the comparison cannot throw or leak length.
 */
export function edgeGateRefuses(input: { pathname: string; header: string | null; secret: string | undefined }): boolean {
  const { pathname, header, secret } = input;
  if (!secret) return false;
  if (OPEN_PATHS.has(pathname)) return false;
  if (header === null) return true;
  return !timingSafeEqual(digest(header), digest(secret));
}
