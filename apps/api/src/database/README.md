# Database workflow

See [integrity rules](AGENTS.md) and [root commands](../../../../README.md).

- migrations/: authoritative ordered schema changes.
- migrate.ts: verifies that the applied history matches the ordered files and checksums before running any pending SQL, then records each migration in its own transaction. Checksums ignore line endings (checksums.ts); the root .gitattributes keeps checkouts LF.
- database.ts: shared pool; do not create pools per request.
- create-account.ts: grants access only to active accounts. See the root README for first-account setup.
- seeds/: reserved for explicit seed tasks. Roles and units currently originate in the initial migration.

Set `TEST_DATABASE_URL` to a maintenance connection on a disposable PostgreSQL server with the `CREATEDB` permission, and set `PORT` as described in the root setup. Run `pnpm --filter @coffee-inventory/api test:integration` from the repository root. Each integration suite creates a randomly named database, applies migrations, exercises the real HTTP routes, and drops that database afterward. The suites cover profile/password changes, staff invitations and memberships, shop inventory, and restocks and requests. The ordinary `pnpm test` command does not create a database.

Use a dedicated test database. Successful migration does not verify consumption, expiry scheduling or authorization. Existing manually-created databases require reconciliation before adopting the migration ledger; never mark a migration applied without verifying the existing schema matches it.

See [multi-merchant foundation](MULTI_MERCHANT.md) for migration 004's shop constraints, empty-table prerequisite, verification status and remaining application responsibilities.

After applying migrations to a disposable database, run `psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/database/verify-shop-scoping.sql` from the repository root in PowerShell. Set that environment variable to the disposable database first; this command does not load `apps/api/.env`. The check creates temporary records inside a transaction, proves per-shop ingredient uniqueness and rejects cross-shop recipe links, then rolls back. Do not run it against retained shop data.


## QA data and images

Migration 025 adds the `refunds_within_payment` trigger, which rejects a refund above its captured payment (or on a payment that is not COMPLETED) with SQLSTATE 23514, and the read-only views `batch_ledger_discrepancies` and `order_total_discrepancies` (empty means consistent; safe to query on any database). It also adds the partial report indexes `orders_shop_served_at` and `orders_shop_cancelled_at`. It rewrites no existing rows.

Migration 024 adds optional drink image paths only. Schema migrations never seed the PDF menu. The one-time external local QA fixture and image-export locations are documented in the [root QA guide](../../../../README.md#local-pdf-based-qa-data). Imports use the configured QA database, preserve existing accounts, and create stock balances and ledger records together. Do not copy synthetic prices, recipes or stock into real operations.

