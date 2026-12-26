/**
 * Sends the rows of one confirmed publish, at most 200 a call. Each chunk has its own one-time token,
 * kept with exactly what it sends until it has gone through: a retry of the same rows publishes
 * nothing twice, and changed rows get a new token.
 */
import { MAX_PUBLISH } from '../../components/admin/prices/types';
import { newToken } from '../../lib/new-token';
import type { PriceDesk } from './desk';
import type { ProposedRate } from '../../server/admin/rate-change';
import type { PublishRow } from './rate/rows';

type Answer = Awaited<ReturnType<PriceDesk['publish']>>;
export type Skipped = Extract<Answer, { ok: true }>['skipped'][number];

/** What a result or notice says: in Practice it starts "Practice:", so that nobody takes it for the shop. */
export const saidIn = (space: PriceDesk['space'], words: string) => (space === 'practice' && words ? `Practice: ${words}` : words);

export interface Job {
  /** The rows still to be sent, in chunks, as they were when the sheet opened. */
  chunks: PublishRow[][];
  total: number;
  /** Rows of the chunks that went through. */
  sent: number;
  done: number;
  skipped: Skipped[];
  proposed: ProposedRate[];
  /** A Manager's: one for every chunk. */
  batchId: string | undefined;
  /** A call was made, so what is saved may differ from the list. */
  tried: boolean;
}

export function newJob(rows: PublishRow[], proposed: ProposedRate[], batchId: string | undefined): Job {
  const chunks: PublishRow[][] = [];
  for (let at = 0; at < rows.length; at += MAX_PUBLISH) chunks.push(rows.slice(at, at + MAX_PUBLISH));
  return { chunks, total: rows.length, sent: 0, done: 0, skipped: [], proposed, batchId, tried: false };
}

/** Null when all went through; else the refusal, or 'lost' when no answer came. */
export async function send(
  desk: PriceDesk,
  job: Job,
  sheetToken: string,
  tokens: Map<string, string>,
  onChunk: (rows: PublishRow[]) => void,
): Promise<Extract<Answer, { ok: false }> | 'lost' | null> {
  let first: string | null = sheetToken;
  while (job.chunks.length) {
    const rows = job.chunks[0]!;
    const rest = {
      rows,
      ...(job.proposed.length ? { proposed: job.proposed } : {}),
      ...(job.batchId ? { batchId: job.batchId } : {}),
    };
    const key = JSON.stringify(rest);
    const token = tokens.get(key) ?? first ?? newToken();
    first = null;
    tokens.set(key, token);
    job.tried = true;
    let answer: Answer;
    try {
      answer = await desk.publish({ token, ...rest });
    } catch {
      return 'lost';
    }
    if (!answer.ok) return answer;
    tokens.delete(key);
    job.chunks.shift();
    job.sent += rows.length;
    job.done += answer.done;
    job.skipped.push(...answer.skipped);
    onChunk(rows);
  }
  return null;
}
