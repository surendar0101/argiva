# Architecture Decision Records

Each file records one decision: the context, the options considered, the decision and its consequences. File names follow `NNNN-title.md`. The running summary is in [docs/decisions.md](../decisions.md).

To change a decision, write a new ADR that supersedes the old one, and set the old one's status to `Superseded by NNNN`. Do not rewrite history.

[0018](0018-product-and-stock-model.md) (products, stock and saved prices) partly supersedes [0006](0006-catalog-variant-model.md). [0019](0019-photo-storage-and-publishing.md) (photo storage and publishing) builds on 0018 and supersedes nothing. [0020](0020-cloudflare-worker-in-front-of-cloud-run.md) (Cloudflare Worker in front of Cloud Run) builds on 0001 and 0003 and supersedes nothing. [0021](0021-price-changes-offers-and-history.md) (price changes, offers and history) updates the rounding rule in 0016. [0022](0022-shop-core-and-looks.md) (shop core and looks) updates how looks are used in 0011 and photo delivery in 0019. [0023](0023-search-and-filters.md) (search and filters) builds on 0022 and supersedes nothing. [0024](0024-product-page.md) (the product page) builds on 0018, 0019 and 0022 and supersedes nothing. [0025](0025-admin-frame-and-look.md) (the admin's frame and look, light reads, start-up boost) builds on 0017 and 0022 and supersedes nothing. [0026](0026-product-screens-and-preview.md) (fields that save by themselves, publishing only seen prices, the preview frame, one desk for real and practice) builds on 0018, 0021 and 0025 and supersedes nothing. [0027](0027-price-batches.md) (price batches) builds on 0016, 0021 and 0026 and supersedes nothing.

## Template

```markdown
# NNNN. Title

- Status: Proposed | Accepted | Superseded by NNNN
- Date: YYYY-MM-DD
- Deciders: Owner (+ agent)

## Context
## Options considered
## Decision
## Consequences
```
