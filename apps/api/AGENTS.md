# API rules

Inherit the root guide. src/routes.ts currently owns route registration; src/routes/ is reserved for splitting routes when needed. Do not create competing routers.

- Controllers validate input and translate HTTP; models query data; services coordinate business transactions. Use one checked-out client for every query in a transaction.
- Every route explicitly declares public, authenticated or legacy allowed-role access. Shop-scoped handlers must call requireShopPermission(principal.userId, shopId, permission) before touching shop data; 'authenticated' alone grants no shop data. Add or change permissions only in auth/shopPermissions.ts. Enforce ownership on writes using current database identity, never submitted roles or owner fields.
- Shop roles: managers manage employees only, cannot promote themselves and cannot change owners or other managers (staff.manageManagers is owner-only). Platform administrators are created only through account:create. auth/roles.ts holds legacy global roles for compatibility and grants no workspace access.
- Reuse password/session utilities and the login limiter; keep generic failure responses. Logout revokes sessions; password reset revokes all user sessions. No default passwords.
- Keep tokens out of URLs/logs and persistent browser storage. Production uses HTTPS. Cookie transport would require an explicit CSRF/cookie design.
- Reuse http helpers. Validate field allowlists, identifiers, lengths, ranges and enum values; never spread untrusted request objects into writes.
- Parameterize SQL. BIGINT IDs remain strings in TypeScript. Preserve exact decimal precision for calculations.
- Return explicit response fields and generic unexpected errors with request IDs. Never expose password/session hashes.

Commands live in the root README; database invariants live in src/database/AGENTS.md.
