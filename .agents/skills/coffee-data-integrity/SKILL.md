---
name: coffee-data-integrity
description: Implement or review Coffee Inventory database changes and stock, recipe, order, expiry or payment workflows. Use for data consistency and transaction work, not visual-only changes.
---

# Coffee data integrity workflow

Read the root README for commands and current implementation status, and `apps/api/src/database/AGENTS.md` for authoritative invariants. Read only relevant migrations; do not assume every planned service exists.

1. Identify the operation, actor, affected rows, unit/currency precision and authoritative state. Trace controller, service and model responsibilities without adding layers that have no work.
2. Describe success, retry, cancellation and concurrent-request outcomes. Select transaction boundaries, lock order and idempotency keys appropriate to that operation. Keep external calls outside database transactions.
3. Implement parameterized SQL and constraints where possible. Keep schema changes in a new migration; never repair historical balances by silently editing ledger records.
4. Test the relevant invariant on a disposable PostgreSQL database: duplicate submission, insufficient/expired stock, partial failure rollback, concurrent consumption, or refund limits. Test only cases affected by the change. If no test database is available, report the gap without presenting static checks as transaction verification.
5. Explain migration compatibility and any explicit backfill/reconciliation needed. For production deployment, identify the backup and restore procedure; do not execute deployment or data repair merely because this workflow mentions it.

No hosting vendor, ORM, queue, partitioning or cache is prescribed. Add performance tooling only for a measured need.
