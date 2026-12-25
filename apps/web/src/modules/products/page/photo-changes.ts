/**
 * What is sent for the photos: uploads, which wait in the page's drafts until they are saved, and
 * the changes to saved photos. None is lost silently: a running or failed upload and a typed
 * description count as unsaved.
 */
import { useProductRouter } from '../nav';
import { useState } from 'react';
import { isRedirect, uploadPhoto, type UploadProblem, type UploadServer, type UploadStage } from '../../../components/admin/products/photos-flow';
import type { FormAction } from '../../../components/admin/products/step-form';
import { MESSAGES } from '../../../lib/refusal-messages';
import type { ProductDesk } from '../desk';
import { useSaves } from '../saves/use-field';
import type { Drafts } from './drafts';
import { useSafeRefresh } from './safe-refresh';
import { NOT_A_PHOTO } from './photo-picker';
import { UNREACHED } from './size-table';

export const altKey = (photoId: string) => `photo:alt:${photoId}`;
const UPLOAD = 'photo:up:';

export interface Upload {
  pieceId: string | null;
  replaces: string | null;
  file: File;
  preview: string;
  /** Null while waiting its turn, or once it has failed. */
  stage: UploadStage | null;
  problem: (UploadProblem & { signIn?: boolean }) | null;
}

/** The server's refusals of the file itself: sending it again could not help. */
const NEVER: readonly string[] = [MESSAGES.photo_type, MESSAGES.photo_unreadable, MESSAGES.photo_too_large, MESSAGES.photo_too_many_pixels];

let count = 0;
/** Uploads whose "finish" got no answer: the photo may be saved, so it is never sent again. */
const lost = new Set<string>();
/** One upload at a time. */
const queues = new WeakMap<Drafts, Promise<void>>();

export const uploadsOf = (all: ReturnType<Drafts['all']>, pieceId: string | null): [string, Upload][] =>
  [...all].flatMap(([key, draft]) =>
    key.startsWith(UPLOAD) && (draft.data as Upload).pieceId === pieceId ? [[key, draft.data as Upload] as [string, Upload]] : [],
  );

const read = (drafts: Drafts, key: string) => drafts.all().get(key)?.data as Upload | undefined;
function write(drafts: Drafts, key: string, patch: Partial<Upload>) {
  const now = read(drafts, key);
  if (now) drafts.set(key, { rows: 0, prices: 0, photos: 1, data: { ...now, ...patch } });
}
/** A photo is on its way: publishing now would be refused as out of date. */
export const sendingPhotos = (all: ReturnType<Drafts['all']>): boolean =>
  [...all].some(([key, draft]) => key.startsWith(UPLOAD) && !(draft.data as Upload).problem);

export function forget(drafts: Drafts, key: string) {
  const url = read(drafts, key)?.preview;
  if (url) URL.revokeObjectURL?.(url);
  drafts.set(key, null);
}

export function useUploads(desk: ProductDesk, productId: string, drafts: Drafts) {
  const engine = useSaves();
  const router = useProductRouter();
  const readAgain = useSafeRefresh(desk, productId);

  async function send(key: string) {
    const item = read(drafts, key);
    if (!item) return;
    if (engine.page().offline) {
      write(drafts, key, { stage: null, problem: { message: 'Waiting for network.' } });
      return;
    }
    write(drafts, key, { stage: 'preparing', problem: null });
    let signIn = false;
    // An action that finds the sign-in ended leaves the page, and the photo with it: asked first.
    const ask = async () => {
      const refusal = await desk.mayStillSave(productId);
      signIn = refusal?.reason === 'signed_out';
      return refusal;
    };
    const server: UploadServer = {
      ...(desk.photos.pause ? { pause: desk.photos.pause } : {}),
      ...(desk.photos.put ? { put: desk.photos.put } : {}),
      request: async (input) => {
        const refusal = await ask();
        return refusal ? { status: 'error', message: refusal.message } : desk.photos.request(input);
      },
      finish: async (uploadId) => {
        const refusal = await ask();
        // What was sent stays on the server, so it can be finished after signing in.
        if (refusal) return { status: 'error', message: refusal.message, retry: true };
        try {
          return await desk.photos.finish(uploadId);
        } catch (error) {
          if (!isRedirect(error)) lost.add(key);
          throw error;
        }
      },
      cancel: async (uploadId) => {
        if (!(await ask())) await desk.photos.cancel(uploadId);
      },
    };
    const stage = (next: UploadStage) => write(drafts, key, { stage: next });
    let problem: UploadProblem | null;
    try {
      problem = item.problem?.retry
        ? await item.problem.retry(stage)
        : await uploadPhoto(item.file, { productId, pieceId: item.pieceId, replacesPhotoId: item.replaces }, server, stage);
    } catch {
      // Also being sent to sign in: the photo stays here.
      problem = { message: UNREACHED };
    }
    const keep = (words: string) => {
      const of = item.pieceId ?? '';
      drafts.setRefusals(of, [...new Set([...(drafts.refusals().get(of) ?? []), `${item.file.name}: ${words}`])]);
      forget(drafts, key);
    };
    if (lost.delete(key)) {
      keep('No answer came, so it may be there already. Check the photos before you add it again.');
      void readAgain();
    } else if (problem && NEVER.includes(problem.message)) {
      // No try could save it, so it is dropped, and why is kept.
      keep(problem.message === MESSAGES.photo_type ? NOT_A_PHOTO : problem.message);
    } else if (problem) {
      write(drafts, key, { stage: null, problem: { ...problem, signIn } });
      // The photo it was to replace may be gone: read the page to see.
      if (item.replaces && problem.message === MESSAGES.not_found) router.refresh();
    }
    else forget(drafts, key);
  }

  const queue = (key: string) => {
    queues.set(drafts, (queues.get(drafts) ?? Promise.resolve()).then(() => send(key)));
  };
  return {
    add(file: File, pieceId: string | null, replaces: string | null) {
      const key = `${UPLOAD}${(count += 1)}`;
      const preview = URL.createObjectURL?.(file) ?? '';
      drafts.set(key, { rows: 0, prices: 0, photos: 1, data: { pieceId, replaces, file, preview, stage: null, problem: null } satisfies Upload });
      queue(key);
    },
    again(key: string) {
      write(drafts, key, { stage: 'preparing' });
      queue(key);
    },
    async discard(key: string) {
      const item = read(drafts, key);
      forget(drafts, key);
      try {
        await item?.problem?.discard?.();
      } catch {
        // The upload then runs out by itself.
      }
    },
  };
}

export interface Said {
  words: string;
  signIn?: boolean;
  bad?: boolean;
}

/**
 * A change to saved photos, sent like any button save. Each raises the product's version by exactly
 * one from the version sent, which the server has just checked.
 */
export function usePhotoChange(desk: ProductDesk, productId: string) {
  const engine = useSaves();
  const router = useProductRouter();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  /** The new version, or null when nothing was changed. */
  async function change(action: FormAction, fields: Record<string, string>): Promise<number | null> {
    if (busy) return null;
    if (engine.page().offline) {
      setSaid({ words: 'Needs a connection', bad: true });
      return null;
    }
    setBusy(true);
    setSaid(null);
    try {
      await engine.idle();
      if (engine.page().unsaved) {
        setSaid({ words: 'Some changes are not saved yet. Save them first.', bad: true });
        return null;
      }
      const release = engine.hold();
      try {
        const refusal = await desk.mayStillSave(productId);
        if (refusal) {
          setSaid({ words: refusal.message, signIn: refusal.reason === 'signed_out', bad: true });
          return null;
        }
        const version = engine.page().actionVersion;
        const data = new FormData();
        for (const [name, value] of Object.entries({ ...fields, expectedVersion: String(version) })) data.set(name, value);
        const answer = await action(data);
        if (answer.status === 'saved') {
          engine.seen(version + 1);
          return version + 1;
        }
        setSaid({ words: 'message' in answer ? answer.message : UNREACHED, bad: true });
        // The page is out of date: ask for it again.
        if ('reload' in answer && answer.reload) router.refresh();
        return null;
      } finally {
        release();
      }
    } catch (error) {
      if (isRedirect(error)) throw error;
      setSaid({ words: UNREACHED, bad: true });
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { busy, said, setSaid, change };
}
