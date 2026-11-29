# Database integrity rules

SQL migrations are the only schema source. Add migrations rather than editing applied ones. Never reset retained data to resolve schema differences. Verify migrations on a disposable database and document compatibility/backfill requirements.

Feature services must enforce these invariants; documentation and schema alone do not implement them:

- Use each ingredient's base unit and explicit conversions. Costs are per base unit. Batch totals reconcile to received quantities.
- Change batch balances and stock movements atomically. Corrections use compensating records, preserving history.
- Consume earliest-expiring eligible batches first. Expiry dates are mandatory and inclusive through the end of the Asia/Manila calendar day. Never consume expired stock while waiting for a disposal job.
- Lock affected rows in a consistent order and re-check stock inside the transaction. Prevent negative balances and duplicate receipt, consumption, payment/refund or expiry effects on retries.
- Preserve actual order prices/names and consumption history when menu recipes change. Never recalculate historical consumption from today's recipe.
- Cancellation returns only unused stock safe to return to the original batch. After preparation starts, require an explicit quantity and reason; unknown or consumed quantities stay deducted. Record the disposition once. Inventory disposition and monetary refunds are separate decisions.
- Reconcile order totals to items using one explicit discount/tax policy. Refunds cannot exceed successfully captured payments; concurrent refunds need transactional checks.
- Deactivate retained accounts, menu items and suppliers. Do not physically delete financial or stock history through generic CRUD.
- Audit meaningful changes and actors/reasons; exclude credentials, hashes and tokens. A system write-off is not proof of physical disposal.

Before real shop use, define backup retention and verify restoration. Add indexes for actual query patterns; use query plans when investigating slowness. Avoid speculative caching or partitioning.
