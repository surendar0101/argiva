# Prices screens

The admin's `/admin/prices` and the same screens in Practice. Why they work this way: [ADR 0027](../../../../../docs/adr/0027-price-batches.md), and [ADR 0021](../../../../../docs/adr/0021-price-changes-offers-and-history.md) for prices and offers. Owner and Manager only (`products.price`); the Owner's changes apply at once, a Manager's are requests that the Owner approves.

## The three parts

| Part | Address | What it does |
| --- | --- | --- |
| **Rate change** | `/admin/prices` | 1: new silver rates. 2: tick the prices. 3: confirm and publish, or send for approval |
| **Change many** | `?tab=many` | Raises or lowers typed prices together, or takes a new typed price per row |
| **Offers** | `?tab=offers` | Lists running, upcoming and ended offers and ends them. Offers start from the Products list or the product page |

Select mode and its bulk bar (**Change prices**, **Put on offer**, **End offers**) belong to the Products list: `modules/products/list`.

## Files

| Path | Holds |
| --- | --- |
| `desk.ts` | `PriceDesk`, everything the screens may ask for, and `realDesk` (server actions). Practice has its own (`components/admin/playground/products/practice-price-desk.ts`) |
| `screen.tsx`, `real.tsx` | The switch between the parts; the real page's wrapper |
| `rate/`, `many/`, `offers/` | One folder for each part |
| `send.ts` | Sends rows in groups of 200, one one-time token for each group |
| `kept.ts` | Ticks and typing kept in the tab (`sessionStorage`), for the same person only |
| `outcome.tsx`, `leave-sheet.tsx` | What happened after publishing; asked before leaving unsent work |

The confirm, "why?", offer and leave-guard parts are in `components/admin/price-sheets`, so the Products list can use them too (modules do not import each other). A new call goes into `PriceDesk` and needs both desks.

## Rules the screens keep

- Nothing is published without a confirm sheet and one tap. Published prices have no Undo.
- Each published row carries the price version and final price the person saw. One that changed is left out and named.
- At most 200 prices or offers go in a call; more are sent in groups by themselves. A retry reuses a group's token, so nothing is published twice.
- A typed-by-hand price starts unticked in Rate change. A change over 15% says "Big change. Check it." and never blocks.
- Kept work is wiped at sign-out and survives a session that only ends.
- A Manager's later send joins the same batch when every silver type the two share has the same rate (and they share one), so the Owner approves all of it together. The batch is kept in the tab until any of its rates is no longer waiting (decided, replaced, or the category changed); the server refuses a join that could never be approved. Each sent price is remembered with the rates it was sent with. Step 1 says when a rate is already waiting, and that sent prices would be left behind by a different rate.
- A send or save with no answer says it may or may not have gone through, never that it was not sent. A refusal the server answered keeps its own message.
- Words on screen: not "By piece", "By count", "Calculator", "Piece rate" or "Composition".

## Known limits

- The Owner's rate is saved on leaving step 1, before any price changes.
- "why?" at a proposed rate: the shop tile keeps typed-by-hand prices as they are, so it can differ from the shop if a typed row is ticked too. A typed price's author is left out when History cannot tell.
- An offer is saved by percentage; the previewed price is not checked again on saving, so a rate change in between applies it to the newer price.
- Offer rows have no "why?". An offer ended by hand leaves the list at once; one that reaches its end date stays 30 days.
- A raise or lower leaves a row out if rounding would move it the other way.
- A batch is remembered only in the tab that sent it. A send at the same rate from another device or tab starts a new batch, and the first card then says to approve the newer one first.
- A send that leaves out a silver type the batch asked for works that type's prices out at the saved rate. Such a price, if ticked, shows as out of date once the batch's rate is applied, and keeps waiting.
- With two batches waiting for different silver types, a send of both rates joins the later one. The other's prices can be approved after it.
- A batch overtaken by a different rate only says its prices are out of date; send it back.
- Change many, still open while signing out, may write its kept work back after the wipe. It is only ever shown to the same person.
- The confirm and offer sheets need `crypto.randomUUID`, which browsers leave out on a plain `http` network address. Test on a phone over `https` (staging).
- Practice forgets a rate request that a newer one replaced, so a batch sheet left open in another tab can still approve the prices the rate does not affect.
