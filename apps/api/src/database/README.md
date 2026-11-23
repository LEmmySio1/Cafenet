# Database workflow

See [integrity rules](AGENTS.md) and [root commands](../../../../README.md).

- migrations/: authoritative ordered schema changes.
- migrate.ts: transactionally records migration checksums and applies pending SQL.
- database.ts: shared pool; do not create pools per request.
- seeds/: reserved for explicit seed tasks. Roles and units currently originate in the initial migration.

Use a dedicated test database. Successful migration does not verify consumption, expiry scheduling or authorization. Existing manually-created databases require reconciliation before adopting the migration ledger; never mark a migration applied without verifying the existing schema matches it.

See [multi-merchant foundation](MULTI_MERCHANT.md) for the prepared migration, connection status and required tenant-scoping follow-up.

