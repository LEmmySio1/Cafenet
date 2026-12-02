# Backend review (controllers, services, routes, http, config)

Scope traced: POS checkout, order status/cancel/refund, receipts, restocks, waste/adjustments, expiry alerts, notifications, reports, recipes/menu, inventory CRUD.

## Verified without defect (static trace)
- Every shop-scoped handler calls requireRouteShop/requireShopPermission; every service transaction re-checks permission on the transaction client.
- One client per transaction (withTransaction); rollback on any throw.
- Lock order is consistent: shop (checkout) / order -> ingredients (ascending id) -> batches (earliest expiry). Alert job: advisory lock -> shop FOR SHARE -> ingredients -> batches. No cycle found.
- Checkout idempotency (migration 022): lookup and insert both run under the shop lock, scoped by (shop, user, key); changed payload gives 409; replay returns the original order.
- Prices come from the catalog; client prices are rejected by field allowlist. Decimal math uses BigInt units.
- Cancellation: PLACED returns all unused stock automatically (expired/over-capacity portions kept); PREPARING requires explicit, bounded returns; disposition recorded.
- Refund: only CANCELLED orders, only outstanding amount, external payments need a reference.
- Errors: HttpError messages are generic; 500 returns "Internal server error" plus requestId.

## Findings

### BE-01 LOW FIXED
- app.ts:~46. Unhandled errors were logged with only the request ID, so a 500 could not be diagnosed.
- Scenario: any pg error (e.g. constraint violation) during checkout returns a 500; the log held no error class or SQLSTATE.
- Impact: slow incident diagnosis. Fix: log error name and pg code alongside the request ID (no messages, which may contain data). Response body unchanged.

### BE-02 LOW NEEDS-DECISION
- controllers/restocks.ts readReceivedAt: any past or future timestamp is accepted for a delivery.
- Impact: a future-dated receipt is possible; stock is usable immediately regardless. Product rule needed.

### BE-03 LOW OPEN
- controllers/notifications.ts patchNotificationRead: handler name suggests read-only, but readNotification performs the UPDATE; behavior is correct (sets read_at). Documentation clarity only.

### BE-04 LOW OPEN
- orders.ts: a 100%-discount order (total 0) is accepted and records a 0-amount completed payment (allowed by migration 005). Product policy question.

No endpoint, request or response shape changed.

## Checks
- Run: `pnpm typecheck` (see result below).
- Not run: integration tests (no TEST_DATABASE_URL at time of writing); transaction/concurrency behavior is verified by static trace only.
- Run: pnpm typecheck after BE-01 edit: PASS (api and web).

## Proposals received from database
- DB-04 (receiveRestock has no duplicate-submit protection): NEEDS-DECISION. An idempotency key would change the request shape; no migration 026 requested.
- DB-05 (best-sellers "Item sales" ignores order discounts and refunds): OPEN, LOW. It is gross line sales by design; labeling/policy decision.
- DB-06 (EXPIRED alerts resolve on the next 15-minute run): OPEN, LOW. Cadence is intentional.

## Checks update
- Run on the disposable database: `src/pos.integration.test.ts` and `src/orders.integration.test.ts`: 2 tests, 2 pass, 0 fail, 0 skipped. This supports the checkout, cancel and refund reading above.
- Full integration suite, lint and build: run by qa (see docs/reviews/qa-report.md); not run by backend.
