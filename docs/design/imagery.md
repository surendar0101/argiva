# Imagery rules

These rules apply to every product, hero and story image on the ARGIVA site.

## Aspect ratios
- Product images and hero images use a 4:5 ratio (portrait). The home page opening pictures are cut-outs of any shape, with their real width and height recorded.
- Gallery thumbnails are square (1:1).

## Source files
- The long edge must be at least 1600 px.
- The site creates smaller sizes automatically. Upload only the original.

## Sizes the shop loads
The site stores three sizes of every photo: 400, 1200 and 2000 px wide (a photo narrower than a size keeps its own width).
- **400:** the small thumbnails beside the product photo on a computer, and the picture of a piece in the bag. Tiles and the strip also offer it to the browser, which picks by screen width.
- **1200:** the default of each photo in the product page's swipe strip. The strip also offers 400 and 2000 to the browser, which picks by screen width.
- **2000:** the zoom view on the product page. It is loaded only after a shopper taps a photo.
- The first product photo is preloaded and marked high priority; the others load lazily. Every photo keeps its 4:5 shape and recorded width and height so nothing moves when it arrives.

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
