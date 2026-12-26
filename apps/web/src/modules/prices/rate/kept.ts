/** What a rate change keeps in this tab (see ../kept.ts). */
import type { ProposedRate } from '../../../server/admin/rate-change';
import type { Choice } from './rows';
import type { Sent } from './sent';

export interface Kept {
  ticks: Record<string, boolean>;
  choices: Record<string, Choice>;
  step: 1 | 2;
  typed: Record<string, string>;
  proposed: ProposedRate[];
  /** What was left after the last send: kept, but no longer something unsent. */
  settled: Record<string, boolean>;
  /** The proposal the ticks were made for. */
  basis: string | null;
  sent: Sent[];
  /** The batches still to be joined by a later send, each with every rate it asked for. */
  batches: { rates: string; id: string }[];
  /** The price version of each ticked row, to name those that changed meanwhile. */
  seen: Record<string, number>;
}
