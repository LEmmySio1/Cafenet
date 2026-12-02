# Security review (role: security)

Scope: auth, sessions, login limiter, permission enforcement on every route, SHOP_SLUG isolation, owner/manager protections, invitations, token handling, response leakage, web token storage. Result: no CRITICAL or HIGH findings. Every shop-scoped route enforces the correct permission.

## Findings

### SEC-01 MEDIUM OPEN: security follow-up - login limiter table full blocks all new-email sign-ins
- File: apps/api/src/auth/loginLimiter.ts:39-40 (`if (attempts.size >= maxTrackedEmails) return { retryAfter: 1 }`)
- Scenario: an unauthenticated client sends failed logins for 10,000 distinct made-up emails within 15 minutes (each failure stays tracked until its window ends). Afterwards every sign-in, password check and email change for an email not already tracked gets HTTP 429 until entries expire; the attacker can keep refilling.
- Impact: remote denial of sign-in for staff. The fail-closed behavior is intentional and asserted by foundation.test.ts:120-126, so it was not changed.
- Proposed fix: when full and nothing is prunable, evict the oldest entry with `pending === 0` (Map iteration order) instead of rejecting. Trade-off: an attacker flooding 10,000 emails regains a few guesses against one victim per cycle. The test at foundation.test.ts:125 would need updating (qa). Status: OPEN: security follow-up.

### SEC-02 LOW OPEN - re-enabling a membership revives its old sessions
- File: apps/api/src/app/services/staff.ts:56-72 (owner: backend)
- Scenario: a manager disables an employee (access stops, since `authenticate` requires an ACTIVE membership), then re-enables them within 8 hours. The employee's earlier bearer token works again.
- Impact: tokens issued before a disable are not revoked; a stolen token is revived by re-enabling.
- Proposed fix (backend): in `updateStaffMember`, when `status` changes to DISABLED, run `DELETE FROM sessions WHERE user_id = $1` (via a models/staff.ts helper) in the same transaction. Status: OPEN (proposed).

### SEC-03 LOW OPEN (accepted design) - targeted lockout
- loginLimiter.ts keys on email only. Five bad attempts lock a known staff email for 15 minutes (owner included). No per-IP component. Document as accepted, or decide together with SEC-01.

### SEC-04 LOW OPEN - expired sessions are never purged
- apps/api/src/auth/sessions.ts; migration 002 has an index on expires_at but no code deletes expired rows (only logout and password change delete). The table grows with every login. Proposed: `DELETE FROM sessions WHERE expires_at < NOW()` inside `createSession` or the stock-alert job (index.ts is lead-owned). Not applied: low impact, and the best location is outside my files.

### SEC-05 LOW OPEN - scrypt uses Node defaults (N=16384, r=8, p=1)
- apps/api/src/auth/passwords.ts:20. Acceptable but below current OWASP guidance (N=2^17). Raising it needs rehash-on-login; recorded for later, not changed.

### SEC-06 LOW OPEN - invitation token appears in an API URL path
- `GET /invitations/:token` and `POST /invitations/:token/accept`. The link shared with staff uses the URL fragment (`/#/accept-invitation/<token>`), so the page request does not send it, but the API call carries it in the path. Make sure any reverse proxy does not log request paths. Tokens are 256-bit random, stored only as SHA-256, single use, expire after 168 hours. Frontend should clear the hash after accept (frontend to confirm).

### SEC-07 LOW FIXED - roles documentation drift
- docs/roles-and-features.md omitted that ingredient logs need only `inventory.view`, that employees see their own plus today's orders, that menu and dashboard use `pos.use`, and that the alert check uses `inventory.adjust`. Corrected, and an API route to permission map was added.

## Route to permission table (apps/api/src/routes.ts)
Write services also re-check the permission inside their transaction (`requireShopPermission(..., client)`).

| Route | Access | Permission checked | OK |
|---|---|---|:-:|
| GET /health | public | none | y |
| POST /auth/login | public | credentials, limiter, SHOP_SLUG membership | y |
| POST /auth/logout | session | token only | y |
| GET /me, GET/PATCH /me/profile, POST /me/password | session | own account; email and password change need current password | y |
| GET /units | session | none (reference data) | y (LOW: no shop scope) |
| GET /invitations/:token, POST /invitations/:token/accept | public | 64-hex token; issuer permission rechecked | y |
| GET /members, GET/POST /invitations | session | staff.manageEmployees (+ manageManagers rules in service) | y |
| PATCH /members/:id | session | staff.manageEmployees; no self-change, no OWNER target, no MANAGER target or promotion without staff.manageManagers | y |
| DELETE /invitations/:id | session | staff.manageEmployees (+ manageManagers for manager invites) | y |
| GET/PUT /settings | session | shop.settings | y |
| POST /ownership-transfer | session | ownership.transfer + current password + locked session | y |
| GET /reports/sales, /best-sellers | session | finance.view | y |
| GET /reports/audit | session | audit.view | y |
| GET /reports/dashboard | session | pos.use (trend only with finance.view) | y |
| GET/POST /workforce/:kind | session | per kind: attendance.manage, attendance.own, schedules.manage, schedule.own; unknown kind 404 | y |
| GET /ingredients, /ingredients/:id/batches, /ingredient-log | session | inventory.view (costs hidden without inventory.manage) | y |
| POST/PATCH/DELETE /ingredients | session | inventory.manage | y |
| GET/POST/PATCH/DELETE /suppliers | session | suppliers.manage | y |
| GET /menu | session | pos.use | y |
| /drinks, variants (POST/PATCH/DELETE), PUT recipe | session | menu.manage | y |
| POST /orders | session | pos.use | y |
| GET /orders, GET /orders/:id/receipt | session | orders.view; employees limited to own plus today's | y |
| PATCH /orders/:id/status | session | orders.prepare | y |
| GET /orders/:id/cancellation, POST /orders/:id/cancel | session | orders.cancel | y |
| POST /orders/:id/refund | session | refunds.approve | y |
| GET/POST /restocks | session | inventory.receive | y |
| GET/POST /restock-requests | session | restockRequests.create (reviewers see all unless mine=true) | y |
| PATCH /restock-requests/:id | session | restockRequests.review | y |
| POST /waste | session | inventory.recordWaste | y |
| POST /adjustments | session | inventory.adjust | y |
| GET /notifications, PATCH /notifications/:id/read | session | notifications.view (recipient-scoped) | y |
| POST /notifications/check | session | inventory.adjust | y |

`requireShopPermission` (auth/shopPermissions.ts) validates the BIGINT id and joins an ACTIVE membership of an active user to a shop whose slug equals SHOP_SLUG and whose status is not CLOSED. Non-member gives 404; wrong role or non-ACTIVE shop gives 403.

## Deferred features
financeRecords.ts, purchaseOrders.ts, storefront.ts (public and manage) and shopReview.ts (platform) are not imported anywhere outside their own files and have no entries in routes.ts, so they are unreachable (404). Their permissions (`storefront.publish`, `finance.manage`, `purchaseOrders.manage`, `leave.*`) are granted to no role, so they would be denied even if routed. Leave has no route. Workforce attendance and schedules are live and permission-gated.

## Areas checked, no defect
- Sessions: 256-bit random token stored as SHA-256, 8 hour expiry, strict bearer regex, never in URLs or logs. `authenticate` requires an active user, ACTIVE membership and ACTIVE shop with the configured slug on every request, so disabling a member or user takes effect immediately. Password change locks the user row, verifies the current password (limiter shared) and revokes other sessions. `createSession` rechecks the password hash under a row lock. Logout deletes the session.
- Login: unknown emails run a decoy scrypt; unknown, inactive and wrong password give the same 401 message.
- Owner and manager protections: a manager cannot promote to MANAGER or OWNER, touch OWNER or MANAGER members, invite managers or see manager invitations; nobody can change their own membership; ownership transfer needs the owner, the current password and locked state.
- Invitations: 256-bit token hashed at rest, single use, issuer permission and shop status rechecked on preview and accept, existing accounts must authenticate (session or password through the limiter).
- Input: `readFields` allowlists reject unknown keys; JSON body limit 64 KiB and content-type check; SQL in the traced paths is parameterized; drink image path is regex-restricted.
- Leakage: no handler returns password_hash or token hashes; account audit rows carry profile fields only and have shop_id NULL so they are not shown in the shop audit report; 500 responses are generic with a request id. backend's app.ts 500 log change (error class and pg code only) was reviewed and is safe.
- Web (read-only): the bearer token is a module variable in apps/web/src/services/api.ts and is never written to storage (only the theme preference uses localStorage); no innerHTML, dangerouslySetInnerHTML, eval or document.cookie in apps/web/src; server text is rendered through React escaping.

## Checks run
- Static review of routes.ts, all controllers, services/staff.ts, accountSettings.ts, models (staff, accounts, notifications, parts of orders), auth/**, app.ts, http/**, index.ts, web api and auth services.
- `pnpm typecheck`: PASS (api and web).
- `git diff` of app.ts and routes.ts from backend: reviewed.

## Checks not run
- Integration and permission tests: NOT RUN (no TEST_DATABASE_URL yet). No live HTTP probing of the role matrix, no limiter load test, no dependency audit.
- Database-level shop scoping of every model query belongs to database; only spot checks done here.
