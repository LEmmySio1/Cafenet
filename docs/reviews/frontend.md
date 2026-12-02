# Frontend review (apps/web)

Scope: POSPage, OrdersPage, OrderReceipt, CancelOrderDialog, InventoryPage, IngredientBatches, AdjustmentsWastePage, RestockRequestsPage, RestockHistoryPage, NotificationsPage, SalesOverviewPage, BestSellersPage (ReportPage), DrinksRecipesPage.
Request and response shapes were checked against the API controllers and models (orders, movements, notifications, restocks, menu, reports), not the docs. No contract mismatches were found, so nothing was sent to `backend`. Token handling is unchanged: the token stays in memory in services/api.ts, and 401 clears the session via `expire()`. Nothing in the audited screens uses innerHTML, so nothing needed to go to `security`.

## Findings

### FE-01 MEDIUM — Checkout impossible on plain-HTTP LAN tablets
- File: apps/web/src/views/pages/shared/POSPage.tsx (`crypto.randomUUID()` in `submit`)
- Scenario: the POS is opened over `http://<lan-ip>`, which is not a secure context. `crypto.randomUUID` is undefined there, so `submit` throws a TypeError. It is caught and shows "The order could not be confirmed", so no order can ever be placed.
- Impact: POS unusable on non-HTTPS counter hardware.
- Fix: `newCheckoutKey()` falls back to `crypto.getRandomValues` and builds a v4 UUID that the API's checkout-key regex accepts. Status: FIXED

### FE-02 MEDIUM — Refund confirmation has no double-submit guard or pending state
- File: apps/web/src/views/pages/shared/OrdersPage.tsx (refund form; previously a raw `apiRequest` with an unencoded path)
- Scenario: a manager double-clicks "Confirm money returned" on a cancelled order with a refund due. Two POSTs are sent. The button gives no feedback, and the input has no `htmlFor` label association.
- Impact: duplicate refund attempts are possible, and the user gets no confirmation that the request is in flight.
- Fix: new `confirmRefund` service (encoded path, AbortSignal). The page now uses the shared `action` ref and `pending` state, which disables the inputs and button and shows "Saving…". The notice names the order, and the input has a proper label. Status: FIXED. The server-side refund cap is for `backend`/`database`.

### FE-03 MEDIUM — Sales and best-seller reports show money with no currency
- File: apps/web/src/views/pages/shared/ReportPage.tsx
- Scenario: open Sales Overview. "Gross sales", "Net sales", "Refunds" and "Item sales" are bare numbers. The report API returns no currency.
- Impact: units are ambiguous.
- Fix: the page reads `currency` from `GET /shops/:id/menu` (reachable by every role that can open reports, because `pos.use` is part of the manager and owner permission sets) and appends it to money column headers. Status: FIXED (proposed alternative for `backend`: include `currency` in report responses, which would remove the extra request).

### FE-04 LOW — Report filter allows one date, which the API rejects
- File: ReportPage.tsx
- Scenario: choose only "From" and apply. The API returns 400 "Choose a start and end date in order." The UI shows a generic report error, and the grid is cleared.
- Fix: client-side check with a clear message. A hint now states that the report covers served orders in shop-local dates and defaults to today. Status: FIXED

### FE-05 LOW — Payment method shown as a raw code in the sales report
- File: ReportPage.tsx. `BANK_TRANSFER` is now displayed as "Bank transfer" through `paymentMethods`. Status: FIXED

### FE-06 LOW — Receipt line prices have no currency, and a null payment renders blank
- File: apps/web/src/views/components/OrderReceipt.tsx and models/orders.ts. The API can return `paymentMethod: null` (LEFT JOIN on completed payments), but the model typed it as non-null.
- Fix: the Price and Total column headers carry the currency, `paymentMethod` is typed nullable, and a null renders "Not recorded". Status: FIXED

### FE-07 LOW — Stale cancel dialog can mislabel stock outcome
- File: CancelOrderDialog.tsx, OrdersPage.tsx
- Scenario: the dialog opens for a PLACED order while another device moves it to PREPARING. The dialog sends no `returns`, and the API keeps all stock for a PREPARING order. The API is consistent and nothing is lost incorrectly, but the dialog text ("unused ingredients will be returned") is then wrong.
- Fix: none; the board refreshes every 30 s. Status: OPEN (low priority)

### FE-08 LOW — Drinks & Recipes shows prices without a currency symbol
- File: DrinksRecipesPage.tsx. The input label says "shop currency", but list rows show a bare number. The drinks API returns no currency. Status: OPEN. This could be fixed with the same menu-currency read, or by `backend` adding `currency` to `GET /drinks`.

### FE-09 LOW — Batch list does not mark expired batches
- File: IngredientBatches.tsx. The response has no shop timezone or "expired" flag, so the UI cannot label them reliably. The Inventory table does show "expired, awaiting write-off" quantity text. Status: OPEN (proposed: `backend`/`database` add `isExpired` to `GET /ingredients/:id/batches`).

## Verified OK (no defect found)
- POS: duplicate submit blocked by the `request` ref and disabled fieldset. Idempotency key is reused only for an identical payload, and cleared on success. Totals use bigint cents. Unavailable sizes show text. Receipt loads after order placement, with retry.
- Orders: board and log have loading, empty and error states. Status is text, not color alone. Pagination is bounded. Status changes are guarded by a single in-flight action. 401 expires the session globally. 403 shows the API message.
- Cancel dialog: the return fields come from `GET /cancellation` (shape matches). Quantities are limited to `quantityUsed`, with a unit label.
- Inventory, Batches, Adjustments/Waste, Restock Requests, Receive Stock, Notifications, Drinks & Recipes: all use `RecordDialog` or an in-flight guard. Request bodies match the controllers (`/waste`, `/adjustments`, `/restocks`, `/restock-requests`, `/notifications/:id/read`, `/notifications/check`, recipe PUT). Each has loading, empty and error states and labelled controls. Layout uses existing responsive CSS.
- Role checks are presentation only; every action is re-checked server-side.

## Checks run
- `pnpm typecheck`: PASS (api and web)
- `pnpm lint`: PASS (oxlint, web)
- `pnpm --filter @coffee-inventory/web build`: PASS

## Checks not run
- No browser or E2E tooling is available, and apps/web has no test framework (none may be added). Rendered layout, focus order, contrast, narrow-screen behavior and the HTTP-LAN fallback (FE-01) were not exercised in a browser.
- No API or integration run from the web side.

## Changed files
apps/web/src/models/orders.ts, apps/web/src/services/orders.ts, apps/web/src/views/components/OrderReceipt.tsx, apps/web/src/views/pages/shared/OrdersPage.tsx, apps/web/src/views/pages/shared/POSPage.tsx, apps/web/src/views/pages/shared/ReportPage.tsx, docs/reviews/frontend.md

## Manual UI flows for QA
1. POS: add items, pay cash with underpayment (blocked), pay by GCash without a reference (blocked), place the order, check the receipt, double-click "Place order" (one order only). Repeat over plain HTTP if possible.
2. Orders: Start preparing, Mark served, Cancel a PLACED order and a PREPARING order (return quantities). As a manager, confirm a refund on a cancelled order with a double-click.
3. Receipt: status, currency and refund lines show correctly.
4. Inventory and batches: statuses, expired quantity text, batch list.
5. Waste (employee) and adjustment (manager): success notice only after the API confirms.
6. Receive delivery, then check the batch expiry shows.
7. Notifications: mark as read, Check stock now (manager).
8. Sales Overview and Best Sellers: currency in headers, one-sided date error, payment method labels.
9. Expire or revoke a session mid-use: the user is returned to sign-in.
