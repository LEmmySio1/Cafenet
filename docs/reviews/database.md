# Database review

Scope: schema (migrations 001-024), apps/api/src/app/models/**, and the SQL in the GOAL workflows (checkout, cancel, refund, receive, waste, adjust, expiry job, alerts, reports). Static review, plus a limited run on a disposable database (see Checks).

## Findings

### DB-01 Refund cap was enforced only in application code
- Severity: MEDIUM
- File: apps/api/src/database/migrations/001_initial.sql (refunds table, no cap); apps/api/src/app/models/orders.ts refundOrderPayments
- Scenario: any code path (or manual SQL) that inserts a refund without first locking the payment and subtracting prior refunds can create refunds exceeding the captured payment, or refund a FAILED/PENDING payment. The current model function is correct (locks payments, inserts only the remainder), so there is no live exploit in the checked path.
- Impact: refunds exceeding successful payments would be possible through any future or ad hoc writer.
- Fix: migration 028 (written as 025, renumbered when merged with develop) adds trigger `refunds_within_payment` (locks the payment row, requires status COMPLETED, requires cumulative refunds <= amount, SQLSTATE 23514). Applies to new/updated refunds only.
- Status: FIXED (needs QA verification on a disposable DB)

### DB-02 Order number allocation could raise on non-numeric suffixes
- Severity: LOW
- File: apps/api/src/app/models/orders.ts nextOrderNumber
- Scenario: the `::bigint` cast was in the select list while the numeric regex was only a WHERE predicate. PostgreSQL does not guarantee predicate evaluation order, so a row like `20260101-abc` could make the cast error and block all checkouts for that prefix.
- Impact: checkout 500 for the day if such a row ever existed (not reachable through the app today).
- Fix: cast moved inside `CASE WHEN order_number ~ regex`. Signature and behavior unchanged.
- Status: FIXED

### DB-03 No DB-level guarantee that batch balances equal the movement ledger, or order subtotal equals items
- Severity: MEDIUM
- File: schema (ingredient_batches, stock_movements, orders, order_items); services write both sides in one transaction
- Scenario: a writer that updates quantity_remaining without a movement (or vice versa) silently drifts.
- Impact: undetected inventory drift. Application paths reviewed (placeOrder, cancelOrder, recordWaste, adjustStock, expiry job, receiveRestock) all update both in one transaction and keep them equal.
- Fix: migration 028 (written as 025, renumbered when merged with develop) adds read-only views `batch_ledger_discrepancies` and `order_total_discrepancies` (expected empty) for QA/reconciliation. A blocking trigger was deliberately not added: existing integration tests insert orders and batches directly with no matching rows, and legacy data may already differ. 
- Status: FIXED (detection); enforcement NEEDS-DECISION

### DB-04 Receiving a delivery has no duplicate-submit protection
- Severity: MEDIUM
- File: apps/api/src/app/services/restocks.ts receiveRestock; models/restocks.ts insertRestockBatch
- Scenario: double-click or client retry of POST restocks creates two restocks and doubles the stock (batch codes default to random UUIDs, so UNIQUE(restock_item_id,batch_code) never collides).
- Impact: inflated stock after a retry.
- Fix: proposed. Options: idempotency key column like migration 022, or unique (shop_id, supplier_id, reference_number) when a reference is given. Requires a product decision and a request-shape change (backend, frontend).
- Status: NEEDS-DECISION

### DB-05 Best-seller "Item sales" ignores order-level discounts and refunds
- Severity: LOW
- File: apps/api/src/app/controllers/reports.ts (best-sellers query; file owned by backend)
- Scenario: a served order with an order-level discount or a refund contributes full line_total to the drink's sales while the Summary reports net sales; totals do not reconcile.
- Fix: proposed (policy: allocate discount pro rata, or label the column as gross). 
- Status: NEEDS-DECISION

### DB-06 EXPIRED alerts resolve on the next alert run
- Severity: LOW
- File: apps/api/src/app/services/expiry.ts (backend), models/notifications.ts synchronizeStockAlerts
- Scenario: EXPIRED alerts are generated only for batches written off in the current run; the next run (15 min) no longer lists them and resolves them, so critical expiry notices vanish before staff may see them.
- Fix: proposed (derive EXPIRED desired set from EXPIRY movements within a retention window). 
- Status: NEEDS-DECISION

### DB-07 Report queries lacked supporting indexes
- Severity: LOW
- File: migrations; controllers/reports.ts filters orders by shop_id + served_at / cancelled_at
- Fix: migration 028 (written as 025, renumbered when merged with develop) adds partial indexes `orders_shop_served_at`, `orders_shop_cancelled_at`.
- Status: FIXED

## Verified OK (by reading)
- Earliest-expiry allocation: lockBatches orders by ingredient, expiry_date, batch_id with FOR UPDATE; checkout, waste use it. Ties by batch_id.
- Inclusive Manila expiry: every query uses `expiry_date >= today` where today is `statement_timestamp() AT TIME ZONE shops.timezone`; adjust blocks increasing expired stock; cancel returns 0 to expired batches.
- Lock order: shop -> variants/recipes -> ingredients (by id) -> batches (ingredient, expiry, id); cancel: order -> ingredients -> batches. No inversion found.
- Batch totals: CHECK quantity_remaining between 0 and quantity_received; one RESTOCK movement per batch (unique index); one EXPIRY per batch.
- Order totals: CHECK total = subtotal - discount + tax, line_total = qty*price - discount; amounts computed with BigInt fixed-scale (decimals.ts).
- Shop scoping: migration 004 composite FKs (shop_id, id); all reviewed model queries filter by shop_id.
- BIGINT ids cast to text in every model SELECT/RETURNING; NUMERIC returned as strings. All values parameterized; only static column lists are interpolated.
- Refund path (confirmRefund): lockOrder then lockPayments FOR UPDATE, inserts only remainder.

## Migration added
- 028_refund_cap_and_ledger_views.sql (created as 025; renumbered after develop added its own 025–027) (no existing row is rewritten; safe on populated databases).

## Checks
- Run: `pnpm typecheck` (api and web) passed.
- Run on the disposable PostgreSQL 18.7 container (PORT=3998, URL passed inline, not recorded): `npx tsx --test src/orders.integration.test.ts src/reports.integration.test.ts src/pos.integration.test.ts` -> 3 pass, 0 fail. Each suite migrates a fresh random database, so migration 025 applies cleanly. The reports suite inserts a valid refund, which passes through the new trigger.
- Not run by me: direct tests of the 23514 refund-cap cases (over-cap, FAILED payment, concurrent), the two discrepancy views, and the remaining suites. QA owns these.

## Backend responses
- DB-04: backend declined an idempotency key for now (changes request shape); stays NEEDS-DECISION, no migration 026.
- DB-05: backend treats gross line total as by design (labeling/policy question); stays NEEDS-DECISION.
- DB-06: backend says the 15-minute cadence is intentional; recorded as OPEN/LOW.
