# Authentication

This folder owns password hashing, opaque sessions, the login failure limiter, legacy global roles and shopPermissions.ts (shop role features and requireShopPermission). Login, logout and /me handlers live in app/controllers/auth.ts. See [API rules](../../AGENTS.md) and [roles and features](../../../../docs/roles-and-features.md).

The login limiter reserves capacity before looking up sign-in accounts or checking passwords. Sign-in, changing an email address and changing a password share the same five-failure budget per email. The limiter tracks failures for 15 minutes, allows up to four simultaneous attempts per API process, and tracks up to 10,000 email keys. A busy or rate-limited request receives HTTP 429 with `Retry-After`. These limits apply per process. Deployments with multiple API instances need a shared limit to enforce a single budget.
