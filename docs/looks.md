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

Can change: every colour, the display and body fonts, corner radii (controls, badges, media, hero media), and the manifest ornament choices (hero media shape, purity badge style, divider style).

Cannot change: spacing and motion (shared by every look), page structure, copy, pricing, or anything in the admin. Layout and behaviour are the same under every look.

## Later

An admin chooser (pick the look without a restart) is not built yet; today the look is an environment setting.
