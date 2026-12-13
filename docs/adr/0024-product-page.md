# 0024. The product page: two database waits, one add-to-bag rule, no sample photos in public previews

- Status: Accepted
- Date: 2026-12-12
- Deciders: Owner (approved the plan, "Proceed with part 3") (+ agent)

## Context

Most visitors reach a product page from an Instagram or WhatsApp link, on a phone. They should see the piece quickly, add it with one tap (two when it has sizes) and still learn what ARGIVA is. Three things could go wrong: the page waiting on the database too often, the price and "can it be added" rules being written twice (a buy bar that works when a tile's "+" would refuse), and a computer-drawn sample photo showing in a link preview or in search results on the live site.

## Options considered

- **Reads.** Load the piece, then its neighbours, then their parts one after another; or merge the reads into two waits. Chosen: two waits.
- **Add rule.** Each of the tile, the size sheet and the buy bar decides for itself; or one hook and the shop rules in `packages/domain`. Chosen: shared.
- **Sample photos.** Show them everywhere; or keep them out of previews and structured data only in production. Chosen: production only, because staging is already `noindex`.
- **Zoom.** A gesture library, or a native `<dialog>` with the 2000 px copy. Chosen: `<dialog>`, no new library.

## Decision

- **Two waits.** `getProductPage` (`apps/web/src/lib/catalog.ts`) reads the piece, up to four neighbours from the same collection and the categories together first, then the parts of every piece in one read. That is 7 queries in 2 waits for a found piece however many neighbours there are. A missing, draft or retired-collection piece stops after the first wait and the page answers 404. There is no `loading.tsx` in `products/[slug]`, because it would make Next answer 200 before the 404. The metadata and the page share the read through `cache`.
- **One add rule.** What a buy bar, size choice or tile may do comes from `packages/domain/src/shop.ts`: `canAdd`, `quickAdd`, `buyBarState`, `startingChoice`, `priceToShow`, `priceForDisplay`, `onlyOneLikeThis` and `isPieceOption`. Every add goes through the `useAddToBag` hook (`components/shop/use-add-to-bag.ts`), which refuses a quantity above what exists and says when the piece is already in the bag. A piece with several sizes has none chosen at first; a size that sells out while the page is open clears the choice instead of switching to another.
- **After Add:** a toast; the bag count changes. The bag drawer opens only from the bell.
- **Sample photos.** In production, the preview image and the structured-data images use only photos that are not samples. A product with no real photo is `noindex` in production. A product with both kinds is indexable but is left out of the production sitemap (a known mismatch, see below). Elsewhere samples are allowed.

## Consequences

- The page's speed depends on the two-wait read; a change that adds a third wait is caught by the integration tests that count them.
- Changing a price or stock rule means changing `shop.ts` once; the browser parts only draw the answer.
- A mixed product (one real photo, one sample) is indexable but missing from the sitemap, so search engines may find it by other routes only. This was kept as the conservative choice; making the two agree is a follow-up.
- Returns wording on the page is the "(proposed)" text of brand-content section 7, shown as written; the owner confirms it before the shop opens.
