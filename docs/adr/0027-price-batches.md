# 0027. Price batches: a Manager's rate and prices are decided together

- Status: Accepted
- Date: 2026-12-26
- Deciders: Owner (approved the [admin redesign design](../superpowers/specs/2026-12-23-admin-redesign-design.md)) (+ agent)

## Context

A silver rate change moves many prices. Before this, a Manager asked for the rate, waited for approval, then asked for the prices. The Owner saw many single requests, and could approve a price without knowing the rate behind it. The [plan](../superpowers/plans/2026-12-26-admin-3-prices.md) has the task list.

## Options considered

- **A batch table** with its own status, or **a `batch_id` column** on the existing change requests.
- Approving a batch **all or nothing**, or **rate first, then each price on its own**.
- Letting the rate or a price of a batch be decided alone, or not.

## Decision

- A batch is a `batch_id` on change requests (migration `0012`: one column and an index). There is no new table; approving, rejecting and History work per request as before.
- A Manager's proposed rate is not saved. Prices are worked out at it by the same calculation, and the rate request and price requests carry the same batch id. The pricing and offer formulas are unchanged.
- **Approving applies the rate first.** If the saved rate would not then be the one the prices were worked out at, nothing is approved and the message names the rate; the batch can still be sent back. If that rate is already saved, the rate request is set aside and the prices are judged.
- Prices are then judged one by one, as before. One that is out of date is left out and keeps waiting.
- The rate cannot be decided alone while prices wait with it, and a price cannot be approved alone while its rate waits. A price can still be sent back alone.
- The Owner's decision names the request ids that were on screen. Requests that joined the batch or replaced them since are not decided.
- One call decides at most 200; each step has its own one-time token, used again only to retry that step. One decision lists at most 5,000 requests.
- A later send by the same Manager joins the waiting batch (the screen keeps its id) when the two share at least one silver type and every type they share has the same rate. It may carry more or fewer types; new ones are asked for in the batch. The Owner decides only the ids shown, so this is safe. The server refuses the join if the batch is another person's, any rate it asked for is no longer waiting, or a category changed since its rate was asked.
- The Owner does not use batches for rates: the Owner's rate is saved at once and the prices are published separately.

## Consequences

- A newer request for the same item still replaces the older one, so a batch's count can drop. A rate request already waiting for a silver category is replaced by a new one; the confirm sheet says so. Prices already sent at another rate can then no longer be approved, and are offered to send again. If the newer request, from another batch, is for the same rate, the older card says to approve the newer one first.
- Left-out prices do not count towards the 200 and attempts are not capped. A very large batch after a settings change could time out; it can still be sent back.
- The earlier app ignores `batch_id` ([rollback](../runbook.md#7-rollback)).
