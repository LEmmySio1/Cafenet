# Migrations

Add the next numbered SQL migration; never edit applied migrations. Follow [database rules](../AGENTS.md). Migration commands and existing-database limitations are documented in the root README.

Migration 023 enforces at most one active Owner per shop and validates the checkout key and hash as a pair. It preserves existing records. If an existing database has multiple active Owners in one shop, confirm the intended owner and reconcile memberships before retrying. Verify on a restored copy before applying to retained operational data. A rollback uses a new migration to drop the unique index and check constraint if required.

Migration 025 adds an empty table for waste retry keys. It needs no stock backfill and preserves existing records. Apply it before deploying the API and web updates. If reverting application code, retain this table to preserve retry history.

Migration 026 extends the stock operation key table for adjustments and deliveries and preserves existing waste keys. Apply it during a coordinated API and web update because it renames the table used by migration 025. The prior API requires the old table name, so a code rollback needs a coordinated schema rollback that preserves recorded keys.

Migration 027 adds a nullable physical disposal confirmation timestamp without backfilling old alerts. Apply it before the matching API update. The previous API ignores the column, but its stock job may close pending expiry alerts automatically. Stop that job during cutover.

Migration 028 adds the `refunds_within_payment` trigger (refunds above a completed payment fail with SQLSTATE 23514), the read-only `batch_ledger_discrepancies` and `order_total_discrepancies` views (no rows means consistent), and partial report indexes on served and cancelled orders. It rewrites no existing rows.
