/** Reading the rates and the review. A read that fails leaves no old prices on the screen. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReviewRow } from '../../../server/admin/price-review';
import type { ProposedRate, RateClash } from '../../../server/admin/rate-change';
import type { PriceDesk, SilverRate } from '../desk';

export interface ReviewData {
  categories: SilverRate[];
  /** Null while they are read again, and after that failed. */
  rows: ReviewRow[] | null;
  gstOn: boolean;
}

const NO_READ = 'Could not load the review.';

/** Every clash is the very rate that was proposed: it has been approved meanwhile. */
export const approved = (clashes: RateClash[], proposed: ProposedRate[]) =>
  proposed.length > 0 &&
  clashes.every(
    (clash) =>
      clash.rateChanged &&
      proposed.some((rate) => rate.silverCategoryId === clash.silverCategoryId && rate.ratePaisePerGram === clash.ratePaisePerGram),
  );

export interface ReviewEvents {
  /** Every read that succeeded. */
  read: (categories: SilverRate[]) => void;
  /** The rates proposed are no longer on top of what is saved. */
  withdrawn: (clashes: RateClash[], wasApproved: boolean) => void;
  /** The first read, which decides what opens. */
  opened: (rows: ReviewRow[], rates: ProposedRate[], clashed: boolean) => void;
}

export function useReview(desk: PriceDesk, events: ReviewEvents) {
  const [data, setData] = useState<ReviewData | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const reads = useRef(0);
  const on = useRef(events);
  useEffect(() => {
    on.current = events;
  });

  /** Takes the prices off the screen; the categories stay, so that a rate can still be typed. */
  const drop = useCallback(() => setData((now) => now && { ...now, rows: null }), []);

  const load = useCallback(
    async (asked: ProposedRate[], first = false): Promise<void> => {
      const read = ++reads.current;
      let rates = asked;
      let clashed = false;
      const fail = (message: string) => {
        drop();
        setFailed(message);
      };
      try {
        for (;;) {
          const [silver, review] = await Promise.all([desk.silverRates(), desk.review(rates.length ? { proposed: rates } : undefined)]);
          if (read !== reads.current) return;
          if (!silver.ok) return fail(silver.message);
          if (!review.ok) {
            if (!('clashes' in review)) return fail(review.message);
            on.current.withdrawn(review.clashes, approved(review.clashes, rates));
            clashed ||= !approved(review.clashes, rates);
            rates = [];
            continue;
          }
          setFailed(null);
          on.current.read(silver.categories);
          setData({ categories: silver.categories.filter((category) => category.active), rows: review.rows, gstOn: review.gst.enabled });
          if (first) on.current.opened(review.rows, rates, clashed);
          return;
        }
      } catch {
        if (read === reads.current) fail(NO_READ);
      }
    },
    [desk, drop],
  );

  /** Puts another read's prices up, and discards any still on its way. */
  const show = (rows: ReviewRow[], gstOn: boolean) => {
    reads.current += 1;
    setFailed(null);
    setData((now) => now && { ...now, rows, gstOn });
  };

  return { data, setData, failed, setFailed, load, drop, show };
}

export type Review = ReturnType<typeof useReview>;
