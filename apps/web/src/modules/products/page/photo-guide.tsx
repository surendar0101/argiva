/**
 * "How to take a good photo" (spec 2.6): three line drawings. It opens by itself only the first time
 * Take photo is used on this device; "Do not show again", ticked, is what keeps it from returning.
 */
import { useState } from 'react';
import { ModalSheet } from '../../../components/admin/frame/more-sheet';
import styles from './photos.module.css';

const KEY = 'argiva.admin.photo-guide';

/** Whether Take photo should show the guide first. A device that keeps nothing is not asked again and again. */
export function guideWanted(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== 'off';
  } catch {
    return false;
  }
}

const remember = (off: boolean) => {
  try {
    if (off) window.localStorage.setItem(KEY, 'off');
    else window.localStorage.removeItem(KEY);
  } catch {
    // Nothing is kept on this device.
  }
};

const PANELS = [
  {
    title: 'Plain background',
    words: 'White paper or cloth',
    drawing: (
      <>
        <path d="M8 34h48l-6 18H14z" />
        <circle cx="32" cy="42" r="6" />
      </>
    ),
  },
  {
    title: 'Daylight',
    words: 'By a window, no flash',
    drawing: (
      <>
        <path d="M8 8h24v40H8zM20 8v40M8 28h24" />
        <circle cx="50" cy="44" r="8" />
        <path d="M36 18l8 8M36 30l6 4" />
      </>
    ),
  },
  {
    title: 'Something for size',
    words: 'A coin beside it shows how big it is',
    drawing: (
      <>
        <circle cx="22" cy="34" r="13" />
        <circle cx="22" cy="34" r="8" />
        <circle cx="48" cy="38" r="9" />
        <path d="M45 38h6" />
      </>
    ),
  },
];

export function PhotoGuide({ onClose, onTake }: { onClose: () => void; onTake?: (() => void) | undefined }) {
  // Ticked the first time; after that, what was chosen.
  const [off, setOff] = useState(true);
  const close = () => {
    remember(off);
    onClose();
  };
  return (
    <ModalSheet title="How to take a good photo" onClose={close}>
      <ul className={styles.panels}>
        {PANELS.map((panel) => (
          <li key={panel.title}>
            <svg viewBox="0 0 64 60" aria-hidden="true" className={styles.drawing}>
              {panel.drawing}
            </svg>
            <span>
              <strong>{panel.title}</strong>
              <br />
              <span>{panel.words}</span>
            </span>
          </li>
        ))}
      </ul>
      <label className={styles.tick}>
        <input type="checkbox" checked={off} onChange={(event) => setOff(event.target.checked)} />
        Do not show again
      </label>
      {onTake ? (
        <button
          type="button"
          className={styles.take}
          onClick={() => {
            close();
            onTake();
          }}
        >
          Take the photo
        </button>
      ) : null}
    </ModalSheet>
  );
}
