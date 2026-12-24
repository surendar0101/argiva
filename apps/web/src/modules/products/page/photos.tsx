/**
 * The Photos section (spec 2.6): the product's photos as tiles, and the same for one piece in its
 * row. A photo is added when picked, moved and removed at once; a description is saved by its button.
 */
import { useSaidWords } from '../nav';
import { useEffect, useId, useRef, useState } from 'react';
import { MAX_ALT_LENGTH, MAX_PHOTOS } from '../../../lib/photo-files';
import { MESSAGES } from '../../../lib/refusal-messages';
import type { ProductPhotoView } from '../../../server/admin/product-reads';
import type { ProductDesk } from '../desk';
import list from '../list/list.module.css';
import { useSavePage } from '../saves/use-field';
import { useDrafts } from './drafts';
import { altKey, uploadsOf, usePhotoChange, useUploads, type Upload } from './photo-changes';
import { FULL, PhotoPicker, photoRefusal } from './photo-picker';
import type { PageProduct } from './page-product';
import page from './page.module.css';
import styles from './photos.module.css';
import { Section } from './section';
import { SignInAgain } from './size-table';

const STAGES = ['preparing', 'uploading', 'checking and saving'] as const;
const sentence = (words: string) => `${words[0]!.toUpperCase()}${words.slice(1)}…`;
const GONE = 'The photo it was to replace is gone.';

/** The section's title, to take the focus when what had it is about to go. Asked before it goes. */
function titleNear(from: Element | null): HTMLElement | null {
  const title = from?.closest('section')?.querySelector('h2') ?? null;
  if (title) title.tabIndex = -1;
  return title;
}

interface Props {
  desk: ProductDesk;
  product: PageProduct;
  /** Null for the product's own photos. */
  pieceId?: string | null;
  code?: string;
  /** This person may change the photos. */
  editable: boolean;
  uploadsOn: boolean;
}

function UploadTile({
  upload,
  name,
  onAgain,
  onAsNew,
  onDiscard,
}: {
  upload: Upload;
  /** The photo it replaces, or null when that one is gone. */
  name: string | null;
  /** Not where the photos can no longer be changed. */
  onAgain: (() => void) | null;
  /** Offered when what it was to replace is gone and there is room. */
  onAsNew: (() => void) | null;
  onDiscard: (from: Element) => void;
}) {
  const gone = upload.replaces !== null && name === null;
  const { problem, stage, file } = upload;
  return (
    <li className={styles.tile}>
      {upload.preview ? (
        // The photo as chosen, from this device.
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.picture} src={upload.preview} alt="" />
      ) : null}
      <p className={styles.fileName}>{upload.replaces && name ? `${file.name}, replacing ${name}` : file.name}</p>
      {problem ? (
        <div>
          <p className={page.problem} role="alert">
            {gone ? GONE : problem.message}
          </p>
          {problem.signIn ? <SignInAgain /> : null}
          {onAgain && !gone ? (
            <button type="button" className={page.link} onClick={onAgain}>
              Try again with {file.name}
            </button>
          ) : null}
          {gone && onAsNew ? (
            <button type="button" className={page.link} onClick={onAsNew}>
              Add as a new photo
            </button>
          ) : null}
          <button type="button" className={page.link} onClick={(event) => onDiscard(event.currentTarget)}>
            Discard {file.name}
          </button>
        </div>
      ) : (
        <div role="status">
          <progress className={styles.progress} max={STAGES.length + 1} value={stage ? STAGES.indexOf(stage) + 1 : 0} aria-label={file.name} />
          <span>{stage ? sentence(stage) : 'Waiting…'}</span>
        </div>
      )}
    </li>
  );
}

export function Photos({ desk, product, pieceId = null, code, editable, uploadsOn }: Props) {
  const id = useId();
  const state = useSavePage();
  const { drafts, all, refusals } = useDrafts();
  const saidWords = useSaidWords();
  const { busy, said, setSaid, change } = usePhotoChange(desk, product.id);
  const [open, setOpen] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const refused = refusals.get(pieceId ?? '') ?? [];
  const setRefused = (words: string[]) => drafts.setRefusals(pieceId ?? '', words);
  const uploads = useUploads(desk, product.id, drafts);
  const removeButton = useRef<HTMLButtonElement>(null);
  const [kept, setKept] = useState(0);
  // "Keep" goes with its question: back to the button that asked it.
  useEffect(() => {
    if (kept) removeButton.current?.focus();
  }, [kept]);
  const [dragged, setDragged] = useState<string | null>(null);
  /** What a change made of the list, until the page read that holds it arrives. */
  const [made, setMade] = useState<{ version: number; ids: string[] } | null>(null);

  const given = product.photos.filter((photo) => photo.pieceId === pieceId);
  const photos =
    made && product.version < made.version
      ? made.ids.flatMap((one) => given.filter((photo) => photo.id === one))
      : given;
  const waiting = uploadsOf(all, pieceId);
  const of = code ? ` of ${code}` : '';
  const offline = state.offline;
  const ready = state.ready && !busy;

  function add(files: File[]) {
    const refusals: string[] = [];
    // Counted as they are added: replacements take no new place.
    let taken = photos.length + uploadsOf(drafts.all(), pieceId).filter(([, one]) => !one.replaces).length;
    for (const file of files) {
      const why = photoRefusal(file) ?? (taken >= MAX_PHOTOS ? FULL : null);
      if (why) refusals.push(`${file.name}: ${why}`);
      else {
        taken += 1;
        uploads.add(file, pieceId, null);
      }
    }
    setRefused(refusals);
  }

  async function move(photo: ProductPhotoView, to: number) {
    const from = photos.indexOf(photo);
    if (!ready || from < 0 || to < 0 || to >= photos.length || to === from) return;
    const ids = photos.map((one) => one.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    const version = await change(desk.photos.reorder, { productId: product.id, pieceId: pieceId ?? '', photoIds: ids.join(',') });
    if (version === null) return;
    setMade({ version, ids });
    setSaid({ words: saidWords(`That photo is now photo ${to + 1} of ${ids.length}.`) });
  }

  async function remove(photo: ProductPhotoView, from: Element) {
    const title = titleNear(from);
    title?.focus({ preventScroll: true });
    setAsking(false);
    const version = await change(desk.photos.remove, { photoId: photo.id });
    if (version === null) return;
    drafts.set(altKey(photo.id), null);
    setMade({ version, ids: photos.filter((one) => one !== photo).map((one) => one.id) });
    setOpen(null);
    setSaid({ words: saidWords('Photo removed.') });
  }

  async function describe(photo: ProductPhotoView, alt: string) {
    if (!ready) return;
    const version = await change(desk.photos.saveAlt, { photoId: photo.id, alt });
    if (version === null) return;
    if (drafts.all().get(altKey(photo.id))?.data === alt) drafts.set(altKey(photo.id), null);
    setSaid({ words: saidWords('Description saved.') });
  }

  const chosen = photos.find((photo) => photo.id === open);
  const index = chosen ? photos.indexOf(chosen) : -1;
  const typed = chosen ? (all.get(altKey(chosen.id))?.data as string | undefined) : undefined;
  const name = `photo ${index + 1}${of}`;
  const full = photos.length + waiting.filter(([, one]) => !one.replaces).length >= MAX_PHOTOS;

  return (
    <div>
      <p className={styles.count}>
        {photos.length} of {MAX_PHOTOS}
      </p>
      {photos.length || waiting.length ? (
        <ol className={styles.tiles} aria-label={`Photos${of}`}>
          {photos.map((photo, at) => (
            <li
              key={photo.id}
              className={styles.tile}
              draggable={editable && ready && !offline}
              onDragStart={(event) => {
                event.dataTransfer?.setData('text/plain', photo.id);
                setDragged(photo.id);
              }}
              onDragEnd={() => setDragged(null)}
              onDragOver={(event) => {
                if (dragged) event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                const moved = photos.find((one) => one.id === dragged);
                setDragged(null);
                if (moved) void move(moved, at);
              }}
            >
              {photo.src ? (
                // The staff-only route serves a small size; Next's optimiser could not sign in to it.
                // eslint-disable-next-line @next/next/no-img-element
                <img className={styles.picture} src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} draggable={false} />
              ) : (
                <p className={page.hint}>Photo not kept: {photo.alt}</p>
              )}
              {at === 0 && !pieceId ? <span className={`${list.stamp} ${styles.main}`}>MAIN</span> : null}
              {all.has(altKey(photo.id)) ? <p className={page.hint}>Description not saved</p> : null}
              {editable ? (
                <button
                  type="button"
                  className={styles.more}
                  aria-label={`Options for photo ${at + 1}${of}`}
                  aria-expanded={open === photo.id}
                  aria-controls={open === photo.id ? `${id}-options` : undefined}
                  onClick={() => {
                    setAsking(false);
                    setSaid(null);
                    setOpen(open === photo.id ? null : photo.id);
                  }}
                >
                  …
                </button>
              ) : all.has(altKey(photo.id)) ? (
                <>
                  <p className={page.hint}>You typed: {all.get(altKey(photo.id))!.data as string}</p>
                  <button
                    type="button"
                    className={page.link}
                    aria-label={`Discard your words for photo ${at + 1}${of}`}
                    onClick={(event) => {
                      titleNear(event.currentTarget)?.focus({ preventScroll: true });
                      drafts.set(altKey(photo.id), null);
                    }}
                  >
                    Discard
                  </button>
                </>
              ) : null}
            </li>
          ))}
          {waiting.map(([key, upload]) => {
            const at = photos.findIndex((one) => one.id === upload.replaces);
            return (
              <UploadTile
                key={key}
                upload={upload}
                name={at < 0 ? null : `photo ${at + 1}`}
                onAgain={editable ? () => uploads.again(key) : null}
                onAsNew={
                  editable && uploadsOn && !full
                    ? () => {
                        void uploads.discard(key);
                        uploads.add(upload.file, pieceId, null);
                      }
                    : null
                }
                onDiscard={(from) => {
                  titleNear(from)?.focus({ preventScroll: true });
                  void uploads.discard(key);
                }}
              />
            );
          })}
        </ol>
      ) : (
        <p>No photos yet.</p>
      )}
      {editable && chosen ? (
        <div id={`${id}-options`} className={styles.options} role="group" aria-label={`Photo ${index + 1}${of} options`}>
          <div className={page.choices}>
            {([['earlier', index - 1], ['later', index + 1]] as const).map(([way, to]) => (
              <button
                key={way}
                type="button"
                className={page.button}
                aria-disabled={!ready || offline || to < 0 || to >= photos.length || undefined}
                onClick={() => void move(chosen, to)}
              >
                Move {name} {way}
              </button>
            ))}
          </div>
          <div className={page.field}>
            <label className={page.label} htmlFor={`${id}-alt`}>
              Description of {name}
            </label>
            <input
              id={`${id}-alt`}
              aria-describedby={`${id}-alt-hint`}
              className={page.input}
              maxLength={MAX_ALT_LENGTH}
              value={typed ?? chosen.alt}
              data-alt-of={chosen.id}
              onChange={(event) => {
                const next = event.target.value;
                drafts.set(altKey(chosen.id), next === chosen.alt ? null : { rows: 0, prices: 0, words: 1, data: next });
              }}
              // Spaces at the ends are not kept, so they are no change.
              onBlur={(event) => {
                if (event.target.value.trim() === chosen.alt.trim()) drafts.set(altKey(chosen.id), null);
              }}
            />
            <span id={`${id}-alt-hint`} className={page.hint}>
              Read aloud to people who cannot see the photo.
            </span>
          </div>
          <div className={page.choices}>
            <button
              type="button"
              className={page.primary}
              aria-disabled={!ready || offline || typed === undefined || undefined}
              onClick={() => {
                if (typed !== undefined) void describe(chosen, typed);
              }}
            >
              Save description
            </button>
            {uploadsOn ? (
              <span className={styles.control}>
                <input
                  id={`${id}-replace`}
                  className={styles.file}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => {
                    const input = event.currentTarget;
                    const file = input.files?.[0];
                    input.value = '';
                    if (!file) return;
                    const why = photoRefusal(file);
                    setRefused(why ? [`${file.name}: ${why}`] : []);
                    if (!why) uploads.add(file, pieceId, chosen.id);
                  }}
                />
                <label htmlFor={`${id}-replace`} className={styles.pick}>
                  Replace {name}
                </label>
              </span>
            ) : null}
            {asking ? null : (
              <button ref={removeButton} type="button" className={page.button} onClick={() => setAsking(true)}>
                Remove {name}
              </button>
            )}
          </div>
          {asking ? (
            <div className={page.notice}>
              <p>Remove {name}? It is deleted, and this cannot be undone.</p>
              <div className={page.choices}>
                <button
                  type="button"
                  className={page.button}
                  autoFocus
                  onClick={() => {
                    setAsking(false);
                    setKept((times) => times + 1);
                  }}
                >
                  Keep {name}
                </button>
                <button
                  type="button"
                  className={page.primary}
                  aria-disabled={!ready || offline || undefined}
                  onClick={(event) => void remove(chosen, event.currentTarget)}
                >
                  Yes, remove {name}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      <p className={said?.bad ? page.problem : page.result} aria-live="polite" role="status">
        {said?.words}
      </p>
      {said?.signIn ? <SignInAgain /> : null}
      {refused.length ? (
        <>
          <div className={page.problem} role="alert">
            {refused.map((words) => (
              <p key={words}>{words}</p>
            ))}
          </div>
          <button
            type="button"
            className={page.link}
            onClick={(event) => {
              titleNear(event.currentTarget)?.focus({ preventScroll: true });
              setRefused([]);
            }}
          >
            Close this message
          </button>
        </>
      ) : null}
      {editable && !uploadsOn ? <p className={page.notice}>{MESSAGES.photos_off}</p> : null}
      {editable && uploadsOn ? full ? <p className={page.hint}>{FULL}</p> : <PhotoPicker onFiles={add} count={photos.length} /> : null}
    </div>
  );
}

/**
 * The words typed for photos the page no longer has, and the saver of every typed description, which
 * leaving the page can ask for.
 */
function Descriptions({ desk, product }: { desk: ProductDesk; product: PageProduct }) {
  const { drafts, all } = useDrafts();
  const { said, change } = usePhotoChange(desk, product.id);
  const typed = () =>
    [...drafts.all()].flatMap(([key, draft]) => (key.startsWith(altKey('')) ? [[key, draft.data as string] as const] : []));
  async function saveAll(): Promise<boolean> {
    let done = true;
    for (const [key, alt] of typed()) {
      if (drafts.stuck.has(key)) continue;
      const photoId = key.slice(altKey('').length);
      const version = await change(desk.photos.saveAlt, { photoId, alt });
      // More may have been typed while it was on its way: that is kept.
      if (version === null || drafts.all().get(key)?.data !== alt) done = false;
      else drafts.set(key, null);
    }
    return done;
  }
  // Stored already (its answer was lost, or someone typed the same): no longer a draft. Not while it
  // is being typed, or a space could not be typed.
  useEffect(() => {
    for (const photo of product.photos) {
      const words = drafts.all().get(altKey(photo.id))?.data as string | undefined;
      if (words?.trim() !== photo.alt.trim()) continue;
      if (document.activeElement?.getAttribute('data-alt-of') !== photo.id) drafts.set(altKey(photo.id), null);
    }
  }, [product.photos, drafts]);
  useEffect(() => {
    drafts.savers.set('photos', saveAll);
    return () => void drafts.savers.delete('photos');
  });
  const gone = [...all].filter(([key]) => key.startsWith(altKey('')) && !product.photos.some((photo) => altKey(photo.id) === key));
  return (
    <>
      {gone.map(([key, draft]) => (
        <div key={key} className={page.notice}>
          <p>A photo you were describing is no longer here. Your words: {draft.data as string}</p>
          <button type="button" className={page.link} onClick={() => drafts.set(key, null)}>
            Discard these words
          </button>
        </div>
      ))}
      {said ? <p className={page.problem}>{said.words}</p> : null}
    </>
  );
}

export function PhotosSection({ desk, product, editable, uploadsOn }: Omit<Props, 'pieceId' | 'code'>) {
  return (
    <Section name="photos" title="Photos">
      {!editable && product.state === 'published' ? <p>This product is published. Only the Owner and Managers can change its photos.</p> : null}
      {desk.space === 'practice' ? (
        <p className={page.notice}>Practice photos are shown from this device only. They are never uploaded, and they are not kept.</p>
      ) : null}
      <Photos desk={desk} product={product} editable={editable} uploadsOn={uploadsOn} />
      <Descriptions desk={desk} product={product} />
    </Section>
  );
}

/** A piece's own photos, in its row; drawn when opened, or while something of them is unsaved. */
export function PiecePhotos(props: Props & { pieceId: string; code: string }) {
  const { all, refusals } = useDrafts();
  const [open, setOpen] = useState(false);
  const photos = props.product.photos.filter((photo) => photo.pieceId === props.pieceId);
  const unsaved = uploadsOf(all, props.pieceId).length > 0 || photos.some((photo) => all.has(altKey(photo.id)));
  const shown = unsaved || refusals.has(props.pieceId);
  if (!props.editable && !photos.length && !shown) return null;
  return (
    <details open={open || shown} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className={page.link}>
        Photos of {props.code} ({photos.length} of {MAX_PHOTOS})
      </summary>
      {open || shown ? <Photos {...props} /> : null}
    </details>
  );
}
