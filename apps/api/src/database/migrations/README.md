# Migrations

Add the next numbered SQL migration; never edit applied migrations. Follow [database rules](../AGENTS.md). Migration commands and existing-database limitations are documented in the root README.

Migration 023 enforces at most one active Owner per shop and validates the checkout key and hash as a pair. It preserves existing records. If an existing database has multiple active Owners in one shop, confirm the intended owner and reconcile memberships before retrying. Verify on a restored copy before applying to retained operational data. A rollback uses a new migration to drop the unique index and check constraint if required.
