# 0016. Pricing module, silver categories and price approval

- Status: Accepted
- Date: 2026-11-27
- Deciders: Owner (+ agent)
- Supersedes: the two pricing modes and the formula in [0007](0007-pricing-modes-order-snapshot.md); the price approval rule (maker-checker) in [0008](0008-admin-rbac-maker-checker.md). The order price snapshot in 0007 still stands.

## Context

The owner said on 26 November 2026 that there is no built-in silver formula, that pricing differs by product, and that every rate and charge is entered by the owner. The full requirements are in [pricing and owner dashboard](../superpowers/specs/2026-11-27-admin-pricing-overview.md) and the [stage 1 design](../superpowers/specs/2026-11-27-stage1-pricing-signin-design.md). The older engine in `@argiva/domain` (purity multipliers, fixed or silver-rate mode) does not match them.

## Options considered

For the rules:

- Extend the older engine. Rejected: it assumes a formula by purity that the owner does not use.
- A formula language the owner types. More flexible, but easy to get wrong and hard to explain. Rejected.
- Two methods with ordered charge lines the owner configures. Chosen.

For approval:

- A different Owner or Manager approves every price change (0008). Replaced: in a family business it blocks the owner.
- The Owner's changes apply at once; a Manager's changes wait for the Owner. Chosen.

For practice:

- A practice copy in the database. Shareable, but practice values could leak into real data. Rejected.
- A playground in the browser using the same pricing module. Chosen.

## Decision

- `@argiva/pricing` is a pure package: whole numbers only (paise, hundredths of a gram, basis points), nothing read from a database or settings, no rule of its own. Its [README](../../packages/pricing/README.md) states every rule with worked examples.
- Two methods. **Piece rate:** the price is typed. **Calculator:** weight × the silver category's rate, then the owner's charge lines in order (fixed, per gram, or percent of the silver value or of everything above), then rounding; a typed price may replace the suggestion.
- Rounding: a step of ₹1, ₹10 or ₹50, to the nearest (halves up) or upwards. Default: nearest ₹1.
- Typed and calculated prices are before GST. GST is one setting applied last, followed by the same rounding. Off by default.
- A missing rate, weight or price gives no price and a reason, never a guess.
- **Silver categories** hold a rate, purity, finish and charge lines. Categories and charge templates are deactivated, not deleted. Rate history is kept.
- **Approval:** the Owner's changes apply at once; a Manager's become requests with old and new values; only the Owner approves or rejects, with an optional note. A newer request replaces an older one for the same item. A Manager saving an item unchanged withdraws only their own waiting request, never another person's, which would vanish without its author knowing. A request whose item has changed since is refused. A Catalog Editor can only look. Rounding and GST are Owner only.
- In a comparison, an item left unticked keeps its saved price. A price typed over a calculated one is flagged and starts unticked. Piece rate prices start ticked.
- Practice stays in the browser only until sign-out (decided 8 December 2026, stage 2b): all of it is removed on signing out and whenever the sign-in page is reached.
- The shop keeps using the older code until stage 4.

## Consequences and accepted trade-offs

- **Rounding after GST can lower a price. This is an open owner decision.** As built, with GST on, rounding to the nearest ₹10 or ₹50 can give a final amount below the price before tax: ₹121.00 plus 3% GST is ₹124.63, which to the nearest ₹50 becomes ₹100.00. A small price can also grow a lot (₹10 becomes ₹50). The "up" mode never goes below price plus GST. GST is recorded on the chosen price whatever the final amount is. TODO(owner): keep this, round up when GST is on, or round differently; confirm with an accountant before switching GST on.
- Limits chosen while building (not stated by the owner): GST rate 0% to 40%; percentage charges up to 1000%; at most 20 charges; names up to 80 characters, charge names 60. The GST number is required to switch GST on, but **its format is not checked**.
- The 3% GST default for silver jewellery was checked only against secondary web sources. TODO(owner): confirm.
- An Owner approves their own changes without a second person; the audit log records them.
- Saving rounding or GST settings applies at once. No product prices exist yet, so there is nothing to review; stage 3 adds review and publish, including a clear warning for typed prices when GST is switched on.
- The same name rule and "one waiting request per item" are enforced by the service (one lock for all pricing changes); the database backs only part of this.
- The database does not check the contents of stored charge lines; the service does.
- Two pricing engines exist until stage 4.
- Practice is lost at every sign-out, made-up practice included. After a session ends by itself, it stays on the device until the sign-in page is next opened there: the browser cannot be reached before that.
