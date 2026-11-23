# API ownership

See [root setup](../../README.md) and [API rules](AGENTS.md).

| Location | Responsibility |
|---|---|
| src/index.ts | Startup and shutdown |
| src/app.ts | Dispatch, access checks and error responses |
| src/routes.ts | Active exact-path registry |
| src/app/controllers | Validation and HTTP responses |
| src/app/services | Business rules and transactions |
| src/app/models | Parameterized queries; accept the transaction client when needed |
| src/auth | Passwords, sessions, login limiting and shop permissions |
| src/config | Environment validation |
| src/http | Shared transport helpers |
| src/database | Pool, migrations and schema history |

Feature folders are placeholders until needed. Shared transport/auth code already has an owner; do not duplicate it in app/middleware. Implemented endpoints: `GET /health`, `POST /auth/login`, `POST /auth/logout` and `GET /me` (account, platform-administrator flag, and active shop memberships with their permissions). Business endpoints are not implemented. `src/database/create-account.ts` is the operator command for first accounts; see the root README.
