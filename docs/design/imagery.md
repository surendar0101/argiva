# Imagery rules

These rules apply to every product, hero and story image on the ARGIVA site.

## Aspect ratios
- Product images and hero images use a 4:5 ratio (portrait). The home page opening pictures are cut-outs of any shape, with their real width and height recorded.
- Gallery thumbnails are square (1:1).

## Source files
- The long edge must be at least 1600 px.
- The site creates smaller sizes automatically. Upload only the original.

## Backgrounds
- Use plain backgrounds only: a mist-grey surface, or indigo cloth.
- No props that compete with the piece, and no busy patterns.

## Colour
- Show the metal's true colour. Silver must look like silver.
- No warm filters or golden grading on silver.
- Rose-gold or oxidised finishes must look the way the piece does in hand.

## Required shots per product
- Front view on the plain background.
- One hand-held "scale" shot, so buyers can judge the size.
- Close-ups of the hallmark and the clasp are recommended.

## Alt text
- Pattern: `[item], [view]`. For example: "Ghungroo payal, worn on ankle".
- Do not repeat the price or purity in alt text; those are shown as text on the page.

## Sources
- How to take them with a phone: [photo guide](../photo-guide.md).
- Until ARGIVA's own photos exist, products use the computer-drawn samples, marked "Sample", never on the live site ([runbook](../runbook.md#sample-products)).
- Openly licensed stock pictures may appear as scenery, with their credit recorded, never as a product for sale (owner, 11 December 2026).
- As built: the home page's stock and drawn pictures are listed in `apps/web/src/shop-content.ts`, each marked `sample: true`, labelled "Sample" on the opening, and never shown on the live site. The worn photo shows its credit beneath it. The share image `share.jpg` is brand art only (the moon and the wordmark), because links from the live site send it ([runbook](../runbook.md#replacing-the-sample-pictures)).
- Opening pictures that are not samples float over the moon: use a cut-out with a see-through background.
- Never use supplier photos or photos copied from other websites.
