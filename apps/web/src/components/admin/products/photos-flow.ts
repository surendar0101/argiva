/**
 * Sending one photo from the browser: a quick check of the file, a link from the server, the file put
 * straight into storage with that link's headers, then the server asked to check and record it.
 */
import { MAX_PHOTO_BYTES, PHOTO_TYPES } from '../../../lib/photo-files';
import { MESSAGES } from '../../../lib/refusal-messages';
import type { PricingFormState } from '../form-state';
import type { FormAction } from './step-form';

export interface UploadTarget {
  productId: string;
  /** Null for the product's own photos. */
  pieceId: string | null;
  /** The photo this one takes the place of, if any. */
  replacesPhotoId: string | null;
}

export type UploadRequest = UploadTarget & { contentType: string; bytes: number };

export type UploadTicket =
  | { status: 'ready'; uploadId: string; url: string; headers: Record<string, string> }
  | { status: 'error'; message: string };

/** `retry` marks a refusal after which the same upload can be finished again. */
export type FinishAnswer = PricingFormState | { status: 'error'; message: string; retry: true };

export interface UploadServer {
  request: (input: UploadRequest) => Promise<UploadTicket>;
  finish: (uploadId: string) => Promise<FinishAnswer>;
  cancel: (uploadId: string) => Promise<void>;
  /** The wait before the automatic second try. */
  pause?: () => Promise<void>;
  /** Takes the file instead of `fetch`. Practice has one, and keeps the file in the browser. */
  put?: typeof fetch;
}

/** Why a photo was not saved, and what can still be done with what was already sent. */
export interface UploadProblem {
  message: string;
  /** Finishes the same upload again, without choosing or sending the file again. */
  retry?: (onStage: (stage: UploadStage) => void) => Promise<UploadProblem | null>;
  /** Gives the upload up, so it stops holding a place. */
  discard?: () => Promise<void>;
}

export type UploadStage = 'preparing' | 'uploading' | 'checking and saving';

const UNREACHABLE =
  'The site could not be reached. Check your connection, reload the page to see whether the photo was saved, and try again.';

/** A server action that sends the person elsewhere (to sign in) rejects with this; Next handles it. */
export const isRedirect = (error: unknown): boolean => {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT');
};

const wait = () => new Promise<void>((done) => setTimeout(done, 2000));

/** Anything but being sent to sign in is told as a reason. */
const unreachable = (error: unknown): UploadProblem => {
  if (isRedirect(error)) throw error;
  return { message: UNREACHABLE };
};

async function discard(server: UploadServer, uploadId: string): Promise<void> {
  try {
    await server.cancel(uploadId);
  } catch (error) {
    // The upload then runs out by itself.
    if (isRedirect(error)) throw error;
  }
}

/** Asks for the sent file to be saved, `tries` times while the server says it can be asked again. */
async function finish(
  server: UploadServer,
  uploadId: string,
  onStage: (stage: UploadStage) => void,
  tries: number,
): Promise<UploadProblem | null> {
  try {
    onStage('checking and saving');
    const answer = await server.finish(uploadId);
    if (answer.status !== 'error') return null;
    if (!('retry' in answer)) return { message: answer.message };
    if (tries > 1) {
      await (server.pause ?? wait)();
      return finish(server, uploadId, onStage, tries - 1);
    }
    return {
      message: answer.message,
      retry: (stage) => finish(server, uploadId, stage, 1),
      discard: () => discard(server, uploadId),
    };
  } catch (error) {
    return unreachable(error);
  }
}

export const quickRefusal = (file: File): string | null => {
  if (!PHOTO_TYPES.includes(file.type)) return MESSAGES.photo_type;
  if (file.size > MAX_PHOTO_BYTES) return MESSAGES.photo_too_large;
  return file.size > 0 ? null : 'This file is empty. Choose another photo.';
};

/** Null when the photo was saved, or why it was not. */
export async function uploadPhoto(
  file: File,
  target: UploadTarget,
  server: UploadServer,
  onStage: (stage: UploadStage) => void,
  put: typeof fetch = server.put ?? fetch,
): Promise<UploadProblem | null> {
  const refused = quickRefusal(file);
  if (refused) return { message: refused };
  try {
    onStage('preparing');
    const ticket = await server.request({ ...target, contentType: file.type, bytes: file.size });
    if (ticket.status === 'error') return { message: ticket.message };
    onStage('uploading');
    // No cookies go with the file: the link itself is the permission.
    const sent = await put(ticket.url, { method: 'PUT', headers: ticket.headers, body: file, credentials: 'omit' }).catch(
      () => null,
    );
    if (!sent?.ok) {
      await discard(server, ticket.uploadId);
      return { message: MESSAGES.upload_failed };
    }
    return await finish(server, ticket.uploadId, onStage, 2);
  } catch (error) {
    return unreachable(error);
  }
}

export interface PhotoStepActions {
  /** Sends one file; null when it was saved, or why it was not. */
  upload: (file: File, target: UploadTarget, onStage: (stage: UploadStage) => void) => Promise<UploadProblem | null>;
  reorder: FormAction;
  remove: FormAction;
  saveAlt: FormAction;
}
