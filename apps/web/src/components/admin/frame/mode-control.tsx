'use client';

import { useId, useSyncExternalStore } from 'react';
import { currentChoice, saveModeChoice, subscribeToChoice, type ModeChoice } from './mode';
import styles from './mode.module.css';

const CHOICES: [ModeChoice, string][] = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['system', 'System'],
];

/** Light, Dark or System for this device. */
export function ModeControl() {
  const name = useId();
  const chosen = useSyncExternalStore(subscribeToChoice, currentChoice, () => 'system' as const);
  return (
    <fieldset className={styles.control}>
      <legend>Screen</legend>
      {CHOICES.map(([value, label]) => (
        <label key={value}>
          <input type="radio" name={name} value={value} checked={chosen === value} onChange={() => saveModeChoice(value)} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
