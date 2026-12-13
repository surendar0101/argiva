# Looks

A look is a theme from `packages/design-tokens/tokens/themes/`. The shop wears the look named by `SHOP_LOOK_ID` (default `chandni`). The admin keeps the theme in `DEFAULT_THEME_ID` (`quiet-luxury`), so changing the shop's look never changes the admin.

## How it plugs in

The shop layout wraps everything in `ShopLook`, a `<div data-theme="...">`. All colours, fonts and corner shapes are CSS variables scoped by `data-theme`, so inside the wrapper they take the look's values. No component names a look; a test (`looks-plug-in.test.ts`) fails if one does.

## Make a festival look

1. Copy Chandni: `pnpm tokens:new diwali-2027 --from chandni`.
2. Edit `packages/design-tokens/tokens/themes/diwali-2027/tokens.json` (palette first, then the semantic tokens) and `theme.json` (label, description, fonts).
3. Run `pnpm tokens:build`. It refuses a text and background pair that fails the contrast check; darken the text value until it passes.
4. If the look uses new fonts, add the `@fontsource/<font>` package to `packages/ui` and import its weights in `packages/ui/src/styles/fonts.ts`.
5. Commit, merge and release it: a look ships inside the app.
6. Wear it by setting `SHOP_LOOK_ID` to `diwali-2027`, and go back by removing it: [how, online and on your computer](runbook.md#changing-the-look).

An id that is not a built theme stops the app at start-up with a clear message.

## What a look can and cannot change today

Can change: every colour, the display and body fonts, corner radii (controls, badges, media, hero media, product tiles), the night-sky colours and the moon on the home page, the shape of the product-tile picture frame, and the manifest ornament choices (hero media shape, purity badge style, divider style, home opening).

Tokens a festival look sets, beside the colours it already has:

| Token or flag | What it controls |
|---|---|
| `color.sky.top`, `middle`, `bottom` | The three colours of the home page sky. Inverse text must read on all three; `pnpm tokens:build` checks it. |
| `color.orb.core`, `edge` | The moon (or lamp, or sun) in the sky. |
| `color.tile.from`, `to` | The soft fill behind a product picture in a tile. |
| `radius.tile` | The corner shape of that picture frame, for example `12rem 12rem 0 0` for an arch or `0` for square. |
| `ornaments.opening` | `orb` draws the moon over the sky; `plain` leaves a plain band in the sky colours. |

`pnpm tokens:build` refuses a look with no `opening` or no sky colours.

The product page is look-neutral: it names no look and uses only tokens. Its closing "foot" band (a short brand line, collection links and Instagram) uses the sky colours (`color.sky.top` and `color.sky.middle`) with inverse text, so a festival look that sets the sky colours changes the foot too. It was checked under `warm-craft` as well as `chandni`, with no leftover Chandni colour and inverse text at 4.5:1 or better on all four built looks.

A look applies to the home page, the listings, search and the other shop pages. Parts 2 and 3 were checked with `warm-craft` as well as `chandni`: the pages stayed whole and readable.

Cannot change: spacing and motion (shared by every look), page structure, copy, pricing, or anything in the admin. Layout and behaviour are the same under every look.

## What is not in the look

What the home page says and shows (headline, lead collection, price shelves, suggested searches, opening and worn pictures) lives in `apps/web/src/shop-content.ts`, so a festival look needs no code change there. See [runbook section 17](runbook.md#17-home-page-words-and-pictures-search-and-known-limits). The share image (`share.jpg`) does not follow the look either: its colours are written in `apps/web/scripts/share-image.mjs`.

## Later

An admin chooser (pick the look without a restart) is not built yet; today the look is an environment setting.
