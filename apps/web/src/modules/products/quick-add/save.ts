/**
 * Saving a sheet: make the draft, send its photos, publish. It stops at the first thing that fails,
 * and tries again from there. One press at a time, and never a second product for one sheet.
 */
import { useRef, useState } from 'react';
import { isRedirect, uploadPhoto, type UploadProblem, type UploadServer } from '../../../components/admin/products/photos-flow';
import { MESSAGES } from '../../../lib/refusal-messages';
import type { QuickAdded } from '../../../server/admin/quick-add';
import { UNREACHED } from '../page/size-table';
import type { QuickAddDesk } from './desk';
import type { Sent } from './form';
import type { Held } from './photos';

/** `publish` is the main button; a Manager's sends the price and stops short of publishing. */
export type Mode = 'draft' | 'publish' | 'page';

export interface Said {
  words: string;
  signIn?: boolean;
  /** Pressing again carries on from where it stopped. */
  again?: Mode;
  /** The server's token may be gone: sent only if the person says so. */
  old?: Mode;
}

const A_DAY = 24 * 60 * 60 * 1000;

export function useSave(
  desk: QuickAddDesk,
  done: (mode: Mode, made: QuickAdded) => void,
  /** The code was taken meanwhile: other words for it, if the sheet could put it right. */
  codeGone: () => Promise<string | null>,
) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const [made, setMade] = useState<QuickAdded | null>(null);
  const [uploaded, setUploaded] = useState(0);
  const running = useRef(false);
  const unanswered = useRef<{ body: string; token: string; at: number } | null>(null);
  const progress = useRef<{ made: QuickAdded | null; uploaded: number; retry: UploadProblem['retry'] }>({ made: null, uploaded: 0, retry: undefined });

  async function create(mode: Mode, sent: Sent, anyway: boolean): Promise<QuickAdded | null> {
    const body = JSON.stringify(sent);
    let kept = unanswered.current?.body === body ? unanswered.current : null;
    if (kept && Date.now() - kept.at > A_DAY) {
      if (!anyway) {
        setSaid({ words: 'This was sent more than a day ago and no answer came. It may have been saved: look in Products first.', old: mode });
        return null;
      }
      kept = null;
    }
    const request = kept ?? { body, token: desk.token(), at: Date.now() };
    unanswered.current = request;
    const answer = await desk.quickAdd.create({ ...sent, token: request.token });
    if (answer.ok) {
      unanswered.current = null;
      return answer;
    }
    // These may come after the product was made; any other says nothing was.
    if (answer.reason !== 'unavailable' && answer.reason !== 'busy') unanswered.current = null;
    const words = answer.reason === 'duplicate_code' ? ((await codeGone()) ?? answer.message) : answer.message;
    setSaid({ words, signIn: answer.reason === 'signed_out' });
    return null;
  }

  async function upload(mode: Mode, product: QuickAdded, photos: Held[]): Promise<boolean> {
    let signIn = false;
    // An action that finds the sign-in ended leaves the page, and the photos with it: asked first.
    const ask = async () => {
      const refusal = await desk.mayStillSave(product.id);
      signIn = refusal?.reason === 'signed_out';
      return refusal;
    };
    const server: UploadServer = {
      ...(desk.photos.pause ? { pause: desk.photos.pause } : {}),
      request: async (input) => {
        const refusal = await ask();
        return refusal ? { status: 'error', message: refusal.message } : desk.photos.request(input);
      },
      finish: async (uploadId) => {
        const refusal = await ask();
        return refusal ? { status: 'error', message: refusal.message, retry: true } : desk.photos.finish(uploadId);
      },
      cancel: async (uploadId) => {
        if (!(await ask())) await desk.photos.cancel(uploadId);
      },
    };
    while (progress.current.uploaded < photos.length) {
      const { file } = photos[progress.current.uploaded]!;
      const retry = progress.current.retry;
      let problem: UploadProblem | null;
      try {
        problem = retry
          ? await retry(() => {})
          : await uploadPhoto(file, { productId: product.id, pieceId: null, replacesPhotoId: null }, server, () => {});
      } catch {
        problem = { message: UNREACHED };
      }
      progress.current.retry = problem?.retry;
      if (problem) {
        const left = photos.length - progress.current.uploaded;
        setSaid({
          words: `Saved as a draft. ${left} ${left === 1 ? 'photo' : 'photos'} did not upload. ${problem.message}`,
          signIn,
          again: mode,
        });
        return false;
      }
      setUploaded((progress.current.uploaded += 1));
    }
    return true;
  }

  async function publish(mode: Mode, product: QuickAdded): Promise<boolean> {
    const refusal = await desk.mayStillSave(product.id);
    if (refusal) {
      setSaid({ words: `Saved as a draft. ${refusal.message}`, signIn: refusal.reason === 'signed_out', again: mode });
      return false;
    }
    const data = new FormData();
    data.set('id', product.id);
    // Each photo saved has raised the version by one.
    data.set('expectedVersion', String(product.version + progress.current.uploaded));
    const answer = await desk.publish(data);
    if (answer.status === 'saved') return true;
    setSaid({ words: `Saved as a draft. ${'message' in answer ? answer.message : MESSAGES.unavailable}` });
    return false;
  }

  async function run(mode: Mode, sent: Sent, photos: Held[], anyway = false) {
    if (running.current || !desk.online.get()) return;
    running.current = true;
    setBusy(true);
    setSaid(null);
    try {
      let product = progress.current.made;
      if (!product) {
        product = await create(mode, sent, anyway);
        if (!product) return;
        progress.current.made = product;
        setMade(product);
      }
      if (!(await upload(mode, product, photos))) return;
      if (mode === 'publish' && desk.role === 'owner' && !(await publish(mode, product))) return;
      // As the product now stands, but for the publish itself.
      done(mode, { ...product, version: product.version + progress.current.uploaded });
    } catch (error) {
      // Sent to sign in: Next does that itself.
      if (isRedirect(error)) throw error;
      const product = progress.current.made;
      setSaid(product ? { words: `Saved as a draft. ${UNREACHED}`, again: mode } : { words: UNREACHED });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return { busy, said, made, uploaded, run, dismiss: () => setSaid(null) };
}
