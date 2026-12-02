# Coffee Management (12 Digos Coffee Inventory)

An inventory, orders and staff workspace for one configured coffee shop, built with a React frontend and a TypeScript/Node API backed by PostgreSQL. The role matrix tracks implemented workflows and planned features for shop owners, managers and employees. See [roles and features](docs/roles-and-features.md).

## Local setup

1. Install dependencies with `pnpm install --frozen-lockfile` from the repository root.
2. Create an empty PostgreSQL database, for example `coffee_inventory_qa` for local testing.
3. Copy `apps/api/.env.example` to `apps/api/.env` and set `PORT`, `SHOP_SLUG`, and your own database credentials. Never commit secrets. Environment loading works from either the workspace or repository root.
4. Run `pnpm --filter @coffee-inventory/api db:check`, then `pnpm --filter @coffee-inventory/api db:migrate`.
5. Run `pnpm dev` to start the API and web app together in one terminal (Ctrl+C stops both), or `pnpm dev:api` and `pnpm dev:web` in separate terminals.
6. Create your first accounts (see [First accounts](#first-accounts)) and sign in at `http://localhost:5173/#/sign-in`.
7. The frontend calls `/api/...`; Vite reads `PORT` from the development environment or `apps/api/.env` and uses it as the API proxy port. Production hosting must provide the equivalent reverse proxy over HTTPS.

## Database source of truth

`apps/api/src/database/migrations/*.sql` is authoritative. The backend uses `pg` and parameterized SQL; Drizzle and the conflicting partial schema were removed. The initial migration includes the three agreed roles. Do not edit applied migrations: add the next numbered SQL file. The runner checks checksums, serializes migration runs, and records each migration in the same transaction as its changes.

The migrations have NOT been applied to your database automatically. If you already ran the earlier schema.sql manually, do not run the initial migration against that database: first reconcile/baseline its existing schema. Never drop a database containing real data just to run these scripts.

## Adding a feature

Contributor rules live in [AGENTS.md](AGENTS.md). Area-specific guidance lives in [API](apps/api/README.md), [web](apps/web/README.md), and [database](apps/api/src/database/README.md). Read only the area being changed; these guides distinguish existing infrastructure from future feature requirements.

- `src/routes.ts`: register method, path, explicit `public` or `authenticated` access, and controller handler. Shop features check permissions inside the handler with `requireShopPermission`. Use named path segments such as `:shopId` for shop routes. See the [controller guide](apps/api/src/app/controllers/README.md).
- `src/app/controllers/`: validate incoming fields, call services/models, return HTTP responses. Create actual files when implementing features, not empty placeholders.
- `src/app/services/`: business operations involving several queries, such as order consumption. Use a single checked-out PostgreSQL client and transaction for related writes.
- `src/app/models/`: parameterized queries; use `$1`, `$2`, etc. Never interpolate user input into SQL. PostgreSQL BIGINT IDs are strings in TypeScript to avoid precision loss.
- `src/http/`: shared JSON handling and errors. `readJson` returns unknown; feature validators must check type, allowed fields, lengths, quantities, and identifiers.
- `apps/web/src/`: React views/components. Call the API through `services/api.ts`; do not put database credentials in the browser.

The API checks active membership in the configured shop and applies the permissions in auth/shopPermissions.ts. The browser uses those permissions to show the corresponding workspace links.

## Authentication foundation

`auth/passwords.ts` provides salted scrypt hashing and verification. `auth/sessions.ts` provides opaque bearer sessions with hashed tokens in PostgreSQL, expiry, and revocation. Protected routes re-check account activity on every request. `POST /auth/login`, `POST /auth/logout` and `GET /me` are implemented; no default password is seeded. Workspace access uses active membership in the configured shop (see [ADR 0004](docs/adr/0004-single-shop-scope.md)).

Login verifies credentials before creating a session, limits repeated failures per email (in memory, per API process) and returns one generic failure message. Use HTTPS in production. The browser keeps the bearer token in memory, so reloading the tab signs the user out. Logout revokes the session. Revoke all user sessions on password reset and deactivate accounts rather than deleting historical references. Delete expired sessions periodically when adding scheduled jobs. A cookie-based login would instead require cookie and CSRF protections; it is not enabled here.

## Inventory and data integrity

The schema enforces basic foreign keys, amounts, and statuses. Application services still need to enforce cross-record rules: batch totals equal received quantities, movement history matches batch balances, order totals match items, refunds do not exceed successful payments, and recipes consume only unexpired stock. Migration 028 also enforces the refund cap in the database and adds read-only views (`batch_ledger_discrepancies`, `order_total_discrepancies`) that should return no rows when batches and order totals reconcile. Lock affected rows and save related writes atomically. Expiry dates are inclusive through the end of the shop’s business day. The stock job writes off expired batches and raises notifications. An Owner or Manager confirms physical disposal separately. Prevent duplicate processing through transaction/idempotency rules.

`/health` reports process liveness. Use `/ready` to check whether the API can acquire a PostgreSQL connection and run a query. It returns 503 when the probe fails. Unexpected API errors return generic messages with request IDs rather than exposing database details. Audit feature code must exclude passwords, hashes and session tokens. Authentication/ownership helpers are a foundation, not a completed security review of future features.

## Checks

- `pnpm typecheck`
- `pnpm lint`
- `pnpm build`
- `pnpm test`

Tests cover password hashing, HTTP authentication/authorization (including signed-in-only routes), sign-in input validation, login rate limiting, the shop permission matrix, migration checksums, invalid JSON, body size limits and safe error responses. The [database guide](apps/api/src/database/README.md) describes how to run the account integration tests against disposable PostgreSQL databases.


## Package manager

Use Node.js 22.14 or newer in the Node 22 line (the verified local version is 22.23.2), with Corepack and the pnpm version pinned in package.json. Enable Corepack with corepack enable if pnpm is unavailable. The workspace members are defined in pnpm-workspace.yaml; pnpm-lock.yaml is the dependency lockfile. Use pnpm add/remove with --filter to change a workspace dependency, then commit the resulting lockfile. Do not regenerate package-lock.json. Run pnpm lint for frontend lint checks.


The workspace allows only esbuild's dependency build script. Review any additional dependency build-script request before allowing it.

## First accounts

Run `pnpm --filter @coffee-inventory/api account:create` to provision the first Owner for the shop selected by `SHOP_SLUG`. The CLI prompts for account details and a password. Owners can invite Managers and Employees. Managers can invite Employees. Share invitations privately with their intended recipients.
## Backend audit and repair

Use the [roles and features](docs/roles-and-features.md), [single-shop decision](docs/adr/0004-single-shop-scope.md), [API guide](apps/api/README.md) and [contributor rules](AGENTS.md) as the review baseline. The build prompts under docs/codex-build-prompts.md are historical; do not rerun completed steps or introduce deferred features based on that plan. A documented status is a claim to verify, not evidence by itself.

Review these areas:

- Feature completeness: follow required workflows through the actual endpoints, business rules and database writes; identify placeholders, disconnected code and missing failure handling.
- Security: authentication, session revocation, server-side permissions, owner protection, configured-shop boundaries, input allowlists, parameterized queries, explicit response fields, secrets and token-safe logging.
- Business integrity: recipe amounts, usable batch stock, inclusive expiry dates in the shop timezone, earliest-expiry allocation, waste, receiving, cancellation returns, refunds and audit writes. Exercise repeated/concurrent requests and partial failures where affected.
- Maintainability: duplicated logic, unused code, unnecessary indirection and responsibility boundaries. Prefer the smallest behavior-preserving simplification within the existing Node HTTP/PostgreSQL stack.

### Reusable audit-and-fix prompt

```text
Read AGENTS.md, README.md and the relevant area guides. Audit and repair the backend against docs/roles-and-features.md and docs/adr/0004-single-shop-scope.md. Respect the current Owner, Manager and Employee permission model and deferred scope.

If available, use ecc:production-audit and ecc:security-review for assessment, code-review-and-quality for correctness, and code-refactoring-refactor-clean for justified simplification. Use relevant stack-specific guidance only. External skills are optional; the repository rules and local coffee-data-integrity workflow remain applicable.

Trace important operations from routes and authorization through validation, services, queries and constraints. Check missing required behavior, security weaknesses, data integrity, concurrency/retry handling, and unnecessary complexity. Verify claims in documentation against the implementation.

Fix confirmed defects and clearly documented missing requirements within scope. Preserve intended behavior, API contracts, unrelated changes and historical business records. Do not introduce a new framework, ORM or generic abstraction without a concrete need. Do not deploy, reset databases or run tests against retained shop data. Raise uncertain product decisions instead of guessing.

Add or update meaningful tests for changed critical behavior. Run affected checks from this README. Use the database guide for integration tests on disposable PostgreSQL databases. State any checks you could not run.

Report findings by severity with file/line references, failure scenarios and impact. Explain fixes, remaining issues, verification results and limitations. Do not claim complete security or completeness beyond the evidence inspected.
```

For a read-only assessment, replace the repair instruction with: **Audit only; do not modify files. Report prioritized findings and proposed fixes.**

### Verification scope

Use `pnpm typecheck`, `pnpm lint`, `pnpm build` and `pnpm test` as appropriate to the change. The root lint command checks the web application; it is not a backend lint check. The root test command runs the API foundation suite, not the database integration suites. For authorization, stock, money, transactions or migrations, run affected integration suites using the disposable-server setup in the [database guide](apps/api/src/database/README.md). Do not treat a passing build or foundation suite as evidence that concurrency and database invariants were tested.

Update the owning README when behavior or setup changes, and the role matrix when permissions or feature status change. Update AGENTS.md only for contributor rules; keep findings in the review report rather than turning transient findings into permanent rules.

## Local PDF-based QA data

The local `coffee_inventory_qa` database can be populated from an external dataset under `tmp/qa/`; it is not loaded by application startup or migrations. The current local dataset uses 30 unique drink cards from Twelve Coffee Menu Inventory.pdf (the final page duplicates an earlier card). Prices, 12/16 oz sizes, recipes, ingredient costs, stock and expiry dates are synthetic QA assumptions, not verified shop operating data.

The generated `tmp/qa/menu-data.json` is the data source; `tmp/qa/import.mts` imports the catalogue and stock in one transaction using existing model helpers. It requires the configured active QA shop and owner, refuses a non-QA database or nonempty operational catalogue, and records the source fingerprint in an audit entry so rerunning does not duplicate data. `tmp/qa/verify.mts` creates the fixture's three synthetic cash orders through the existing checkout service, checks stock alerts and reconciles the stock ledger. Its checkout keys prevent duplicate sample orders. It does not transfer money or create/reset account passwords. These workstation-local files are ignored and are not included in a fresh checkout.

Original PDF images are exported to `apps/web/public/drink-images/`, also ignored. Migration 024 adds only an optional image path; existing drinks remain valid without images. The POS reads the stored path. For a local build Vite copies the exported files to its output; production artwork must be explicitly supplied rather than relying on this QA export. No image-upload service or binary database storage is introduced.

For a portable demonstration on a fresh checkout, use the separate `cafenet-qa-demo.zip` artifact and follow its setup guide. Create your own QA Owner using `account:create`. The artifact includes the optional catalogue, photos and QA tools, with no database backup or staff accounts. Do not use the QA database or its generated build for shop operations.
