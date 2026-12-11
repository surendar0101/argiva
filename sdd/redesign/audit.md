# Audit of today's shop and admin, 11 December 2026

Every page was photographed at phone (390 px) and computer (1440 px) width: [phone](audit/390/), [computer](audit/1440/). Method and limits are at the end.

## Verdict

The foundations are sound: pages are quick, accessible and never scroll sideways. The shop looks plain because **it shows no jewellery at all**, and buying stops at the cart. The admin is slow because each screen asks the database too many questions, one after another.

## Taps today

| Journey | Today | Target |
|---|---|---|
| Home to a product | 2 taps and a long scroll (category, product) | 3 or fewer |
| Search to a product, phone | 5 (menu, search, tap the box, submit, product), no suggestions | 2 |
| Product to cart | 1, or 2 with a size | 1 |
| Listing to cart | Not possible | 1, or 2 with a size |
| Cart to order | **Not possible**: no checkout | 3 steps to review |
| Admin: add a product | 5 screens; the first has 21 controls and is nearly 4,000 px tall on a phone | 1 screen |
| Admin: change a price | 4 taps plus typing (Products, product, Price, Save) | 1, in the list |
| Admin: change stock | 4 taps plus typing | 1, in the list |
| Admin: process an order | **Not possible**: no orders | With payment |

## Problems, worst first

**Blocking**
1. **No photos reach shoppers.** The product page is hard-wired to "Photograph coming soon" (`components/product/product-gallery.tsx`), and listings pass no photo.
2. **New products don't reach the shop.** The shop still reads the old product tables; what you publish in admin stays hidden.
3. **Nobody can buy.** There is no checkout.

**Serious**

4. **Slow admin.** See below.
5. **Long lists have no pages.** With 200 products, the product list is 73,700 px tall on a phone (about 87 screens) and bulk prices 130,800 px.
6. **No loading state.** Admin has no loading screens, so a slow page looks frozen.
7. **Home page shows no products.** Six text boxes, four paragraphs and a blank picture frame; 5,600 px tall on a phone.
8. **The header reloads the whole page** on every tap: it uses plain links (`packages/ui/.../SiteHeader.tsx`).
9. **Admin Home leads with a tutorial.** Eight instruction cards come before anything that needs doing.

**Moderate**

10. Every page has the same rhythm: centred heading, text, grey boxes. Nothing moves or reacts.
11. Search asks shoppers to know an "SKU", and gives no suggestions, pictures or spelling help.
12. Cart items carry no picture.
13. The footer shows "Details coming soon" for WhatsApp and the grievance officer.

## Why the admin is slow

| Screen | Database statements | Database next door | With a 60 ms delay |
|---|---|---|---|
| Home | 37 | 0.1 s | **4.1 s** |
| Product, price step | 37 | 0.1 s | **3.8 s** |
| Product, details | 29 | 0.1 s | 2.8 s |
| Products list | 14 | 0.05 s | 1.4 s |

The code itself is fast. The waiting is the journey to the database, repeated many times. The database settings on this computer point to **Singapore**, while the site runs in **Mumbai**.

- **Fix, free:** fetch what a screen needs in a few combined requests, show the page frame at once, and page long lists.
- **Not checked:** that staging uses that same database, and the true delay. 60 ms is an assumption.

## What works and stays

- The wording and collection names.
- Purity, weight and finish shown as plain facts.
- The slide-out cart, filters that hide when empty, and the sticky buy button.
- Accessibility, quick shop pages (about 0.4 to 0.7 s on staging once awake, 2 s from cold) and no sideways scrolling.
- The admin's safety: sign-in codes, approvals, history and the practice area.
- The tested pricing and stock rules, untouched by the redesign.

## Impeccable results

The design checker found 6 items: 2 thick side borders in admin, 3 colours outside the design settings (cart drawer, collection grid) and 1 badge corner radius. All are small.

| Area | Score of 4 |
|---|---|
| Accessibility | 4 |
| Speed | 2 (admin) |
| Use of design settings | 3 |
| Phone layout | 3 (endless lists) |
| Distinctive, product-specific design | 1 |
| **Total** | **13 of 20** |

The scores and design opinions are one reviewer's judgement, not the two independent reviews Impeccable recommends.

## Method and limits

- Built from the code of 10 December, 23:13. Only practice-area files and the package lock are newer.
- Local test database, sample products, three test staff. No real data.
- Slow admin was simulated with a 60 ms round trip, not measured on staging.
- Taps were counted from the screens and code, not with customers.
