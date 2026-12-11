# 0022. Shop core and swappable looks

- Status: Accepted
- Date: 2026-12-11
- Deciders: Owner (+ agent)

## Context

The owner wants the shop's style to change often, for example for festivals, while how it works stays robust and rarely changes. The shop also still read the old product tables, so products and photos added in the admin never reached shoppers.

## Options considered

- A theme engine or page builder. Flexible, but large to build, and easy to make poor pages with.
- Rewrite the shop and remove the theme system. More work, and it loses something that already does the job.
- **Keep the theme system and draw a line between rules and screens.** Chosen.

## Decision

- **Looks.** The shop wears the theme named by `SHOP_LOOK_ID` (default `chandni`), applied by a wrapper around shop pages. The admin keeps `DEFAULT_THEME_ID`. No page or component names a theme; a test enforces it. This updates [ADR 0011](0011-design-direction-themes.md): one look at a time, and the admin has its own.
- **Core and design.** `apps/web/src/lib`, `apps/web/src/server`, `packages/domain` and `packages/pricing` never import screens or styles; a lint rule enforces it. Price, offer and availability shown to a shopper are worked out only in `packages/domain/src/shop.ts`.
- **Products.** The shop reads only published products in active categories from the `catalog_*` tables. A product's address is its code in lower case, so changing a code changes its address.
- **Photos.** Photos of published products are public at `/photos/...`. The storage bucket stays private, the database is checked first, and every refusal is the same 404. This updates [ADR 0019](0019-photo-storage-and-publishing.md), where photos were for staff only. Browsers keep a photo for an hour, so unpublishing can take that long to show.
- **Samples.** A photo can be marked as a sample: labelled in the shop, refused on the live site, and it blocks publishing there.

## Consequences

- A new look is a folder of values and one setting. A new page layout is still code.
- Every page waits on a database in another country, so each shop query makes at most two waits.
- The old product tables and pricing code stay, unused, until just before opening.
- A product's link breaks if its code is edited after being shared.
