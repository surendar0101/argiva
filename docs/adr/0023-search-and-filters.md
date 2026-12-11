# 0023. Search by similarity, and filters in the address

- Status: Accepted
- Date: 2026-12-11
- Deciders: Owner (+ agent)

## Context

Shoppers misspell jewellery words ("ankelt", "jumkas"), and the old filters lived only in the browser, so a filtered list could not be shared, bookmarked or reached with the Back button. The system must stay on free plans ([ADR 0012](0012-config-driven.md) and the free-tier rule), and the catalog is small.

## Options considered

- A hosted search service. Better ranking, but another account and a cost or a limit.
- PostgreSQL full-text search. Handles word forms, not spelling slips.
- **PostgreSQL `pg_trgm` similarity.** Chosen: it is in the database we already have.
- For filters: state in the browser, or **in the page address**. Chosen: the address.

## Decision

- **Search.** Plain matches (name, description, collection, code, finish, silver content) plus, from 3 letters, `word_similarity` of at least 0.35 on product and collection names. Order: exact name, starts with, contains, then similarity, then name. The threshold is `SIMILARITY_THRESHOLD` in `apps/web/src/lib/catalog.ts`. Migration `0009` creates the extension. No trigram index yet.
- **Suggestions.** `GET /search-suggestions` returns at most 6 products and 3 collections. It is public, read-only and not cached, and answers only for 2 to 60 characters.
- **Recent searches** stay on the shopper's device (`localStorage`). Text that looks like a phone number or an email is never kept.
- **Filters.** `/shop` and collection pages read `silver`, `finish`, `occasion`, `collection`, `min`, `max`, `stock`, `sort`, `show` and `for` from the address (`apps/web/src/lib/shop-view.ts`) and are rendered on the server. Filtering and sorting run in the app over the published products, not in SQL. A list shows 24 at a time, up to 240; search results stop at 240 too. `for` (from the gift finder) only changes the page's title.

## Consequences

- A filtered list can be shared and works with Back. The filter sheet is a plain form; opening it without scripts relies on the browser supporting `command="show-modal"`.
- The database must allow `pg_trgm`. If it does not, the migration fails and the deploy stops. Not yet verified on the hosted database.
- Search reads every published name, and lists load every published product. Fine for hundreds; revisit (index, filtering in SQL) with thousands.
- A close spelling can also bring up near neighbours; a bad scramble ("chian") is not matched.
- Follow-up: the suggestions route has no rate limit, and there is no trigram index. Both are fine at today's size; add them before traffic or the catalog grows.
