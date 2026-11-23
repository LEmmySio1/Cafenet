# Coffee Management (12 Digos Coffee Inventory)

An inventory, orders and staff workspace for independent coffee shops, built with a React frontend and a TypeScript/Node API backed by PostgreSQL. Working today: the public portal (home, about, contact, registration information, privacy policy, terms), sign-in, and role-based workspace navigation for shop owners, managers, employees and platform administrators. Not implemented yet: registration, POS, inventory, finance and attendance features (their workspace pages are placeholders). See [roles and features](docs/roles-and-features.md).

## Local setup

1. Install dependencies with `pnpm install --frozen-lockfile` from the repository root.
2. Create an empty PostgreSQL database, for example `coffee_inventory_qa` for local testing.
3. Copy `apps/api/.env.example` to `apps/api/.env` and set your own database credentials. Never commit secrets. Environment loading works from either the workspace or repository root.
4. Run `pnpm --filter @coffee-inventory/api db:check`, then `pnpm --filter @coffee-inventory/api db:migrate`.
5. Run `pnpm dev` to start the API and web app together in one terminal (Ctrl+C stops both), or `pnpm dev:api` and `pnpm dev:web` in separate terminals.
6. Create your first accounts (see [First accounts](#first-accounts)) and sign in at `http://localhost:5173/#/sign-in`.
7. The frontend calls `/api/...`; Vite forwards it to the API on port 3000. Change the proxy target if changing the backend port. Production hosting must provide the equivalent reverse proxy over HTTPS.

## Database source of truth

`apps/api/src/database/migrations/*.sql` is authoritative. The backend uses `pg` and parameterized SQL; Drizzle and the conflicting partial schema were removed. The initial migration includes the three agreed roles. Do not edit applied migrations: add the next numbered SQL file. The runner checks checksums, serializes migration runs, and records each migration in the same transaction as its changes.

The migrations have NOT been applied to your database automatically. If you already ran the earlier schema.sql manually, do not run the initial migration against that database: first reconcile/baseline its existing schema. Never drop a database containing real data just to run these scripts.

## Adding a feature

Contributor rules live in [AGENTS.md](AGENTS.md). Area-specific guidance lives in [API](apps/api/README.md), [web](apps/web/README.md), and [database](apps/api/src/database/README.md). Read only the area being changed; these guides distinguish existing infrastructure from future feature requirements.

- `src/routes.ts`: register method, path, explicit `public` or `authenticated` access, and controller handler. Shop features check permissions inside the handler with `requireShopPermission`. Paths are exact; add parameter matching only when a feature needs it.
- `src/app/controllers/`: validate incoming fields, call services/models, return HTTP responses. Create actual files when implementing features, not empty placeholders.
- `src/app/services/`: business operations involving several queries, such as order consumption. Use a single checked-out PostgreSQL client and transaction for related writes.
- `src/app/models/`: parameterized queries; use `$1`, `$2`, etc. Never interpolate user input into SQL. PostgreSQL BIGINT IDs are strings in TypeScript to avoid precision loss.
- `src/http/`: shared JSON handling and errors. `readJson` returns unknown; feature validators must check type, allowed fields, lengths, quantities, and identifiers.
- `apps/web/src/`: React views/components. Call the API through `services/api.ts`; do not put database credentials in the browser.

Role decisions are server-side. Never trust a role or user ID supplied by the browser. Shop roles (OWNER, MANAGER, EMPLOYEE) and their features live in `auth/shopPermissions.ts`; platform administrators (root access) are a separate table and can only be created by the developer with `account:create`. `auth/roles.ts` keeps the legacy global roles for compatibility; it grants no workspace access.

## Authentication foundation

`auth/passwords.ts` provides salted scrypt hashing and verification. `auth/sessions.ts` provides opaque bearer sessions with hashed tokens in PostgreSQL, expiry, and revocation. Protected routes re-check account activity on every request. `POST /auth/login`, `POST /auth/logout` and `GET /me` are implemented; no default password is seeded. Workspace access comes from shop memberships and platform administrators, not `users.role_id` (see [ADR 0003](docs/adr/0003-sign-in-and-role-workspaces.md)).

Login verifies credentials before creating a session, limits repeated failures per email (in memory, per API process) and returns one generic failure message. Use HTTPS in production. The browser keeps the bearer token in memory, so reloading the tab signs the user out. Logout revokes the session. Revoke all user sessions on password reset and deactivate accounts rather than deleting historical references. Delete expired sessions periodically when adding scheduled jobs. A cookie-based login would instead require cookie and CSRF protections; it is not enabled here.

## Inventory and data integrity

The schema enforces basic foreign keys, amounts, and statuses. Application services still need to enforce cross-record rules: batch totals equal received quantities, movement history matches batch balances, order totals match items, refunds do not exceed successful payments, and recipes consume only unexpired stock. Lock affected rows and save related writes atomically. Expiry dates are inclusive through the end of the Manila calendar day; the inventory view excludes expired stock but does not perform disposal. Add scheduled disposal and notifications with the inventory feature. Prevent duplicate processing through transaction/idempotency rules.

`/health` is a process liveness check, not a database readiness check. Unexpected API errors return generic messages with request IDs rather than exposing database details. Audit feature code must exclude passwords, hashes and session tokens. Authentication/ownership helpers are a foundation, not a completed security review of future features.

## Checks

- `pnpm typecheck`
- `pnpm lint`
- `pnpm build`
- `pnpm test`

Tests cover role/ownership policy, password hashing, HTTP authentication/authorization (including signed-in-only routes), sign-in input validation, login rate limiting, the shop permission matrix, invalid JSON, body size limits and safe error responses. Migrations 001–003 and the sign-in, session and shop-access queries were checked manually against disposable PostgreSQL databases; there are no automated database integration tests yet.


## Package manager

Use Node.js 22.14 or newer in the Node 22 line (the verified local version is 22.23.2), with Corepack and the pnpm version pinned in package.json. Enable Corepack with corepack enable if pnpm is unavailable. The workspace members are defined in pnpm-workspace.yaml; pnpm-lock.yaml is the dependency lockfile. Use pnpm add/remove with --filter to change a workspace dependency, then commit the resulting lockfile. Do not regenerate package-lock.json. Run pnpm lint for frontend lint checks.


The workspace allows only esbuild's dependency build script. Review any additional dependency build-script request before allowing it.

## First accounts

Registration and invitations are not built yet. After the migrations (including 003) are applied, create accounts with `pnpm --filter @coffee-inventory/api account:create`. It prompts for the email, name and password (hidden in Command Prompt or PowerShell) and grants one of: platform administrator, owner of a new shop (created as ACTIVE, skipping review), or manager/employee of an existing shop. Run it once per account or shop membership. Option 1 creates a platform administrator (root access); only someone with the database login in `apps/api/.env` can run it, and the website has no way to grant it. Nothing is seeded and passwords are never stored in scripts or committed files.
