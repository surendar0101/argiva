'use client';

import { Button } from '@argiva/ui';
import { useId, useState } from 'react';
import { MAX_PHOTO_BYTES, PHOTO_TYPES } from '../../../lib/photo-files';
import styles from '../admin.module.css';
import { useHydrated } from '../use-hydrated';
import { isRedirect, type UploadProblem, type UploadStage } from './photos-flow';
import own from './products.module.css';

export type SendPhoto = (file: File, onStage: (stage: UploadStage) => void) => Promise<UploadProblem | null>;

type Failed = { key: number; name: string; problem: UploadProblem };

const HINT = `JPEG, PNG or WebP, up to ${MAX_PHOTO_BYTES / (1024 * 1024)} MB each. On a phone you can take one with the camera. HEIC and PDF cannot be used.`;

/**
 * A file picker that sends the chosen files one at a time, says in words how far it is, and says why
 * any file failed, offering to try again where what was sent can still be saved. `full` hides the
 * picker but keeps what was said.
 */
export function PhotoUploader({
  label,
  send,
  replaces,
  full,
}: {
  label: string;
  send: SendPhoto;
  /** Names the photo being replaced, which takes one file. */
  replaces?: string;
  full?: string | undefined;
}) {
  const id = useId();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [failed, setFailed] = useState<Failed[]>([]);

  /** One run at a time; being sent to sign in is not a failure, as Next moves the page itself. */
  async function whileBusy(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      if (!isRedirect(error)) throw error;
      setProgress('');
    } finally {
      setBusy(false);
    }
  }

  const sendAll = (files: File[]) =>
    whileBusy(async () => {
      // Other files were chosen instead of trying these again: they must not go on holding places.
      const left = failed;
      setFailed([]);
      for (const { problem } of left) await problem.discard?.();
      let added = 0;
      for (const [index, file] of files.entries()) {
        const which = files.length > 1 ? `Photo ${index + 1} of ${files.length}, ${file.name}` : file.name;
        setProgress(`${which}: checking…`);
        const problem = await send(file, (stage) => setProgress(`${which}: ${stage}…`));
        if (problem === null) added += 1;
        else setFailed((all) => [...all, { key: index, name: file.name, problem }]);
      }
      if (replaces) setProgress(added ? `Replaced ${replaces}.` : `${replaces} was not replaced.`);
      else setProgress(`Added ${added} of ${files.length} ${files.length === 1 ? 'photo' : 'photos'}.`);
    });

  const tryAgain = ({ key, name, problem }: Failed) =>
    whileBusy(async () => {
      const next = await problem.retry!((stage) => setProgress(`${name}: ${stage}…`));
      setFailed((all) =>
        next === null ? all.filter((one) => one.key !== key) : all.map((one) => (one.key === key ? { key, name, problem: next } : one)),
      );
      setProgress(next ? `${name} was not saved.` : replaces ? `Replaced ${replaces}.` : `Saved ${name}.`);
    });

  return (
    <div className={styles.field}>
      {full ? (
        <p className={styles.hint}>{full}</p>
      ) : (
        <>
          <label htmlFor={id}>{label}</label>
          <p id={`${id}-hint`} className={styles.hint}>
            {HINT}
          </p>
          <input
            id={id}
            className={own.picker}
            type="file"
            accept={PHOTO_TYPES.join(',')}
            multiple={!replaces}
            disabled={!hydrated}
            aria-disabled={busy || undefined}
            aria-describedby={`${id}-hint`}
            onClick={(event) => {
              if (busy) event.preventDefault();
            }}
            onChange={(event) => {
              const input = event.currentTarget;
              const files = [...(input.files ?? [])];
              // So that choosing the same file again is noticed.
              input.value = '';
              if (!busy && files.length) void sendAll(files);
            }}
          />
        </>
      )}
      <p className={progress ? undefined : styles.quiet} role="status">
        {progress}
      </p>
      {failed.length ? (
        <div className={styles.error} role="alert">
          {failed.map((one) => (
            <p key={one.key}>
              {one.name}: {one.problem.message}
            </p>
          ))}
        </div>
      ) : null}
      {failed.some((one) => one.problem.retry) ? (
        <div className={styles.actions}>
          {failed
            .filter((one) => one.problem.retry)
            .map((one) => (
              <Button
                key={one.key}
                variant="outline"
                aria-disabled={busy || undefined}
                onClick={() => {
                  if (!busy) void tryAgain(one);
                }}
              >
                Try again with {one.name}
              </Button>
            ))}
        </div>
      ) : null}
    </div>
  );
}
