import type { Viewer } from '../auth/guard';
import { listPendingRequests, type PendingRequest } from './change-requests';

/**
 * `ok: false` means it could not be read, which is not the same as nothing waiting. `own` says
 * whether the viewer is the person who asked for the waiting change.
 */
export type PendingFor = { ok: true; request: PendingRequest | undefined; own: boolean } | { ok: false };

/** The request waiting for this item. For viewers who may change prices; call after the page's check. */
export async function pendingFor(viewer: Viewer, targetType: PendingRequest['targetType'], id: string): Promise<PendingFor> {
  const pending = await listPendingRequests(viewer);
  if (!pending.ok) return { ok: false };
  const request = pending.requests.find((waiting) => waiting.targetType === targetType && waiting.targetId === id);
  return { ok: true, request, own: request?.requestedBy.id === viewer.id };
}
