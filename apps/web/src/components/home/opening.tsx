'use client';

import { useThemeManifest } from '@argiva/ui';
import { useEffect, useRef, useState } from 'react';
import type { OpeningPicture } from '../../lib/opening-pictures';
import { HomeButton } from './home-button';
import styles from './opening.module.css';

export interface OpeningCollection {
  slug: string;
  /** The short name, as the header writes it. */
  name: string;
  picture: OpeningPicture | null;
}

/** Runs `work` when the browser is idle (or soon after, where it cannot tell). */
function whenIdle(work: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(work);
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(work, 300);
  return () => window.clearTimeout(id);
}

/**
 * The first screen: the sky, the moon in the orb look, one piece swaying, the headline, a button
 * and the collections. The server picked every picture; the only thing done here is the tap that
 * changes the piece. The first picture loads at once and the others when the browser is idle.
 */
export function Opening({ headline, collections }: { headline: string; collections: OpeningCollection[] }) {
  const orb = useThemeManifest().ornaments.opening === 'orb';
  // `chosen` is what the shopper tapped; `displayed` is the picture on show. A tapped picture that has
  // not loaded yet leaves the previous one up until it is ready, so the stage never goes blank.
  const [chosen, setChosen] = useState(0);
  const [displayed, setDisplayed] = useState(0);
  const [loadAll, setLoadAll] = useState(false);
  const chosenRef = useRef(0);
  const loaded = useRef(new Set([0]));
  useEffect(() => whenIdle(() => setLoadAll(true)), []);

  const current = collections[chosen];
  const onStage = collections[displayed];

  const choose = (index: number) => {
    chosenRef.current = index;
    setChosen(index);
    if (!collections[index]?.picture || loaded.current.has(index)) setDisplayed(index);
  };
  const ready = (index: number) => {
    loaded.current.add(index);
    if (index === chosenRef.current) setDisplayed(index);
  };
  const hasPhoto = collections.some((one) => one.picture?.kind === 'photo');
  const disc = orb || hasPhoto;
  const shown = (index: number) => index === 0 || loadAll || index === chosen;

  return (
    <section className={styles.hero} data-orb={orb ? '' : undefined} aria-label="ARGIVA">
      <div className={styles.stage}>
        {disc ? (
          <div className={styles.moon} data-moon={orb ? '' : undefined} data-frame={orb ? undefined : ''}>
            {collections.map((one, index) =>
              one.picture?.kind === 'photo' && shown(index) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={one.slug}
                  src={one.picture.src}
                  srcSet={one.picture.srcSet}
                  sizes="(min-width: 48rem) 40vw, 70vw"
                  alt={index === displayed ? one.picture.alt : ''}
                  width={one.picture.width}
                  height={one.picture.height}
                  data-on={index === displayed ? '' : undefined}
                  fetchPriority={index === 0 ? 'high' : index === chosen ? undefined : 'low'}
                  loading={index === 0 ? 'eager' : undefined}
                  decoding="async"
                  onLoad={() => ready(index)}
                  onError={() => ready(index)}
                />
              ) : null,
            )}
          </div>
        ) : null}
        {!orb && !disc ? <div className={styles.glow} aria-hidden="true" /> : null}
        <div className={styles.orbit}>
          {collections.map((one, index) =>
            one.picture?.kind === 'piece' && shown(index) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={one.slug}
                src={one.picture.src}
                alt={index === displayed ? one.picture.alt : ''}
                width={one.picture.width}
                height={one.picture.height}
                data-on={index === displayed ? '' : undefined}
                fetchPriority={index === 0 ? 'high' : index === chosen ? undefined : 'low'}
                loading={index === 0 ? 'eager' : undefined}
                decoding="async"
                onLoad={() => ready(index)}
                onError={() => ready(index)}
              />
            ) : null,
          )}
        </div>
        {current && !current.picture ? (
          <p className={styles.emptyName} data-empty-name aria-hidden="true">
            {current.name}
          </p>
        ) : null}
        {onStage?.picture?.sample ? <span className={styles.sample}>Sample</span> : null}
      </div>

      <div className={styles.copy}>
        <h1>{headline}</h1>
        <div aria-live="polite">
          {current ? (
            <HomeButton href={`/collections/${current.slug}`} tone="light">
              Shop {current.name.toLowerCase()}
            </HomeButton>
          ) : (
            <HomeButton href="/collections" tone="light">
              Explore collections
            </HomeButton>
          )}
        </div>
      </div>

      {collections.length > 0 ? (
        <div className={styles.row} role="group" aria-label="Collections">
          {collections.map((one, index) => (
            <button key={one.slug} type="button" aria-pressed={index === chosen} onClick={() => choose(index)}>
              {one.name}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
