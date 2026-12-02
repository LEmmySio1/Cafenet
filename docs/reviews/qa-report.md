# QA report

Overall status: QA COMPLETE for the audited scope. Verdict: READY, with the caveats in "Not verified" and the open decisions below. No CRITICAL or HIGH findings are open.

Integration ran against a disposable Docker PG18 (URL passed inline, never stored). Each suite creates and drops its own database. The lead re-ran the full check set on 2026-12-03 against a throwaway PG18 instance: typecheck, web lint and build PASS; `pnpm test` PASS; test:integration PASS 18/18, 0 fail.

## Checks
| Check | Result |
|---|---|
| pnpm typecheck (api, web) | PASS |
| pnpm lint (web, oxlint) | PASS |
| pnpm build | PASS |
| pnpm test (foundation unit) | PASS 9/9. Needs PORT, SHOP_SLUG and DATABASE_URL set inline (a dummy unreachable URL is enough); a bare `pnpm test` fails because config/env.ts throws |
| test:integration | PASS 18/18 (16 existing + 2 new = 18 suites, run together). Needs PORT set in addition to TEST_DATABASE_URL, otherwise every suite fails with "PORT must be between 1 and 65535". Migration 025 applies cleanly |

New tests (QA-owned):
- permissions.integration.test.ts: 25 GOAL routes, per role (OWNER/MANAGER/EMPLOYEE), no/invalid token (401), removed or disabled member (401), other shop (404), logout revocation. PASS.
- dbInvariants.integration.test.ts: DB-01 (refund cap trigger: over-payment, cumulative, FAILED payment, concurrent refunds), DB-02 (order number with non-numeric suffix), DB-03 (reconciliation views empty after checkout). PASS.
- foundation.test.ts: docs/roles-and-features.md vs shopPermissions.ts parity (SEC-07). PASS.

Note: sessions exist only for users with an active membership in the configured shop, so non-member and disabled-member callers get 401, not 404.

## Findings
| ID | Sev | Status | QA verdict |
|---|---|---|---|
| DB-01 refund cap | per database.md | FIXED | VERIFIED (test above) |
| DB-02 order number | per database.md | FIXED | VERIFIED |
| DB-03 ledger/total views | per database.md | FIXED | VERIFIED (views empty after checkout) |
| BE-01 500 log detail | LOW | FIXED | PENDING VERIFICATION until the log format is checked |
| SEC-07 docs drift | LOW | FIXED | VERIFIED (parity test) |
| FE-01 randomUUID fallback | MEDIUM | FIXED | VERIFIED (simulated non-secure context; no real LAN device) |
| FE-02 refund double-submit | MEDIUM | FIXED | VERIFIED (browser) |
| FE-03 report currency | MEDIUM | FIXED | VERIFIED (browser) |
| FE-04 one-sided date filter | LOW | FIXED | VERIFIED (browser) |
| FE-05 payment method label | LOW | FIXED | VERIFIED (browser) |
| FE-06 receipt currency, null payment | LOW | FIXED | VERIFIED for receipt currency; the null-payment path is NOT RUN (cannot be produced from the UI) |

No fix loops were needed; there were no failures attributable to teammates.

## Browser pass
37 checks run (31 role checks plus 6 FE fix checks), 0 failures, 0 blocked. Details: [browser-qa-results.md](browser-qa-results.md). Partial or simulated: M7 (only one Manager existed, so another-Manager protection was checked via the UI only; the API rule is covered by integration tests), FE-01 (simulated non-secure context), FE-06 (null-payment path not run).

For triage (observations, not failures):
- N1: "Received date and time" is required but starts empty; only the browser validation bubble signals it.
- N2: a new drink size is saved Inactive, and Add size has no Active checkbox; it must be activated via Edit size before it shows on the POS.
- N3: Sales Overview "Refunds" cell shows `0` while other cells show `0.00`.
- N4: a refund on a cancelled order does not appear in Sales Overview (served orders only); product decision, related to DB-05.
- N5: Audit Logs time column shows raw UTC ISO timestamps, not shop-local time.
- N6: Managers can assign shifts to the Owner (allowed by `schedules.manage`); policy note only.
- N7: DB-04 at runtime: the delivery form's double-click guard prevented a UI duplicate; the server-side lack of idempotency on API retries is unchanged.
- N8: `account:create` stored a password that did not match the input when prompts were answered through piped input; interactive use unaffected.

## Open / NEEDS-DECISION (product decisions)
- BE-04: discount limits (a 100% discount gives a 0-amount payment).
- BE-02: future-dated deliveries (future receivedAt accepted).
- DB-05: best-seller calculation (sales gross of discounts and refunds).
- DB-06: expiry acknowledgment (EXPIRED alerts resolve on the next run).
- DB-04: retrying a restock can create a duplicate receipt. Confirmed by code reading; not reproduced at runtime. services/restocks.ts receiveRestock inserts a new restock and new restock_items on every POST. There is no idempotency key and no unique constraint on reference_number (migration 001 line 55). UNIQUE(restock_item_id, batch_code) cannot collide, because each POST creates a new restock_item_id and the default batch code is randomUUID. Stays NEEDS-DECISION.

Open LOW: BE-03, SEC-02 to SEC-06, FE-07 to FE-09. Open CRITICAL/HIGH: none.

## Security follow-up
SEC-01 (login limiter capacity): when the tracked-email table is full, new-email sign-ins are blocked. Tracked separately for a security decision.

## Reproducing the checks
- `pnpm test` needs PORT, SHOP_SLUG and DATABASE_URL. A dummy, unreachable DATABASE_URL is enough because the unit suite never connects.
- `pnpm --filter @coffee-inventory/api test:integration` needs TEST_DATABASE_URL and PORT. TEST_DATABASE_URL is a maintenance database on a disposable Postgres; its role needs CREATEDB, and each suite creates and drops its own database.
- Set the variables inline for each command. Never put them in .env or any other file.
- Never point them at the local PG18 service, coffee_inventory_qa or apps/api/.env.
- Example throwaway container (placeholder password; on Git Bash prefix with MSYS_NO_PATHCONV=1):
  `docker run --rm -d --name cafenet-qa-pg -e POSTGRES_USER=cafenet_test -e POSTGRES_PASSWORD=<placeholder> --tmpfs /var/lib/postgresql -p 127.0.0.1:55432:5432 postgres:18-alpine`
  The user created by POSTGRES_USER is a superuser, so it has CREATEDB.

## Not verified
- Browser-pass items not run: a real plain-HTTP LAN tablet, partial refunds (no UI control), EXPIRED write-off (needs a past-expiry batch and the 15-minute job), disabling a signed-in Employee, invitation revoke/reuse, ownership transfer, saving shop settings, visual regression, accessibility (axe) and mobile viewports.
- BE-01 log format was not checked.
- Cases in the plan not automated: GCash, input-validation matrices, status transition rules, concurrent refund via API, cancel above headroom (409), receipt contents, employee data scope. Only the existing suites cover those.
- Session revocation on password change, login limiter 429 and hash-leak checks were not added as new tests. profile.integration.test.ts and staff.integration.test.ts cover some of this.
- Test-plan coverage is partial, not exhaustive.

## Post-merge with develop (PR #2, "Harden CafeNet checkout and inventory workflows")
- **Migration renumbered.** develop added its own migrations 025–027. This branch's refund-cap migration is now `028_refund_cap_and_ledger_views.sql` and runs after them. It was only ever applied to disposable databases.
- **Conflicts resolved:**
  - `app.ts`: took develop's structured request-error log. It supersedes BE-01: it logs only a valid SQLSTATE category, never error messages.
  - `README.md`: kept develop's expiry text and added the migration 028 note.
  - `docs/roles-and-features.md`: kept the merged rows, including develop's new `orders.discount` and disposal-confirmation rows. Added develop's new routes to the route map: `GET /orders/checkouts/:checkoutKey` (`pos.use`), `PATCH /notifications/:id/disposal` (`inventory.adjust`) and the public `/ready`.
  - `POSPage.tsx`: took develop's `usePendingOperation` checkout. The FE-01 fallback for non-secure contexts moved into that hook as `newOperationId()`. develop's hook called `crypto.randomUUID()` directly, which would have brought FE-01 back for checkout, waste, restock and adjustments.
- **Findings that develop's code addresses.** These are covered by develop's own tests; this team did not re-verify them independently:
  - BE-04: discounts now need `orders.discount` (Owner and Manager) and a reason.
  - DB-04: delivery, waste and adjustment retry keys (migrations 025–026).
  - DB-06: physical disposal confirmation (migration 027).
- **Re-run on the merged tree**, on a new disposable PG18 instance:
  - typecheck, web lint and build: PASS
  - `pnpm test`: PASS 10/10
  - test:integration: PASS 18/18, 0 fail
- **Browser pass.** It was run before the merge. It did not cover develop's UI changes: pending-operation notices, disposal confirmation, discount reason.
