# Browser pass checklist (manual)

App: http://localhost:5173/#/sign-in. Empty shop `browser-qa`, fresh throwaway DB, API on port 3999. Use fake data only (owner@example.test, manager@example.test, employee@example.test). Never write real passwords or tokens in this file. Fill in each "Result" line as PASS / FAIL / notes.

Facts read from the web code that shape the steps:
- The POS has a discount field and an amount-tendered field (cash) or a payment reference (other methods). It has NO tax input, so the receipt Tax line appears only when the server returns a tax above 0. Expect no Tax line.
- The only refund control in the UI is on a CANCELLED order that shows "Refund due", for users with `refunds.approve`: "External refund reference (cash can be blank)" then confirm. The UI has no partial-refund input. Partial refunds are tested through the API suite, not here.
- "Check stock now" on Notifications is shown only to Owner and Manager. The background alert job runs once at API start and then every 15 minutes.

## 0. Setup as Owner
Create the Owner first with `pnpm --filter @coffee-inventory/api account:create` (SHOP_SLUG=browser-qa), then sign in.

0.1 Owner, Ingredients & Stock, "Add ingredient": add "Test Milk" with a minimum stock of 5 and a unit. Add "Test Beans" with a minimum of 1. Expected: both appear in the list. Result:
0.2 Owner, Drinks & Recipes, "Add drink" (Test Latte), "Add size" with a price of 100.00, then "Edit recipe" using 2 of Test Milk and 1 of Test Beans. Expected: the recipe saves and the size is sellable. Result:
0.3 Owner, Receive Stock, "Receive delivery" (add a supplier first under Suppliers if the form requires one). Receive Test Milk: batch A, quantity 20, expiry today, plus batch B, quantity 20, expiry 30 days out. Receive Test Beans with quantity 10 and a far expiry. Click "Record restock" ONCE. Expected: the receipt appears in history with both batches. Result:
0.4 Owner, Employee Accounts, "Invite staff": create a MANAGER invitation and an EMPLOYEE invitation, using "Copy link" for each. Expected: a link is shown once; it expires in 7 days. Result:
0.5 In a private window (or after signing out), open the manager link and set a password. Do the same for the employee link. Expected: each account is created. Reopening the same used link gives an error and no new access. Result:

## 1. Sign-in and sign-out
1.1 Owner, Manager and Employee in turn: sign in with the wrong password, then the right one. Expected: wrong password shows an error and no session. Right password opens the workspace. Result:
1.2 Each role: click "Sign out", then press the browser Back button, then refresh. Expected: you stay on the sign-in page, and no workspace content is shown. Result:
1.3 Sign in as Employee in tab 1, sign out in tab 2. Click anything in tab 1. Expected: tab 1 is returned to sign-in (401 handling). Result:

## 2. POS checkout, receipt, cancel and refund (Employee or Owner)
2.1 Employee, Point of Sale: add Test Latte x2, set Discount to 20.00. Expected: Subtotal 200.00, Total 180.00 (currency shown on the amounts). Result:
2.2 Cash with tendered below total, then place the order. Expected: blocked with a clear message, no order created. Result:
2.3 Cash, tendered 200.00. Double-click "Place order". Expected: the button shows "Placing order…" and exactly ONE order is created (check Orders). The receipt shows Subtotal 200.00, Discount 20.00, Total 180.00, Change 20.00, with the currency on the amounts and line prices (FE-06). There is no Tax line. Result:
2.4 Payment method GCash with an empty reference. Expected: blocked. With a reference: placed, and the receipt shows a payment method label and no Change line. Result:
2.5 (FE-01, optional) Open the POS over plain HTTP from another device on the LAN (http://<lan-ip>:5173) and place an order. Expected: it works. Before the fix it failed with "The order could not be confirmed". Result:
2.6 Owner, Ingredients & Stock: check Test Milk and Test Beans stock. Expected: Test Milk is down by 4 and the earliest-expiry batch (A) is used first (see the batch list). Result:
2.7 Owner, Orders: Start preparing, then Mark served, on one order. Expected: the status changes as text. A served order cannot be started again. Result:
2.8 Owner, cancel a PLACED paid order with a reason. Expected: the dialog offers return quantities limited to the quantity used, with units. After confirming, the order is Cancelled and shows "Refund due". Stock increases by the returned amount. Result:
2.9 Cancel a PREPARING order. Expected: the dialog reflects that ingredients are kept (no return fields); the order shows "Refund due". Result:
2.10 (FE-02) On a Refund-due order, type a reference and DOUBLE-click the confirm button. Expected: the button and input disable, "Saving…" shows, the notice says "Refund for order <number> recorded.", and the order no longer shows "Refund due". Check that the refunded amount on the receipt equals the order total and that there is no second refund. Result:
2.11 Reopen the receipt of the refunded order. Expected: a Refund line equal to the total; no further refundable amount remains (no refund form). Partial refund: NOT RUN in the UI (no control). Result:
2.12 Receipt of an order with no recorded payment, if you can create one: it shows "Not recorded" for the payment method (FE-06). Otherwise mark N/A. Result:

## 3. Receiving a delivery twice (DB-04 runtime check)
3.1 Owner, Receive Stock: "Receive delivery" for Test Beans, quantity 5, an expiry in the future, then DOUBLE-click "Record restock". Expected: the dialog disables on the first click. Record: how many receipts appeared in history and how much Test Beans stock increased (5 or 10). Result:
3.2 Repeat, but click submit, then immediately press Refresh or resubmit after the dialog closes. Record whether a second receipt appears. A second receipt means DB-04 is confirmed at runtime. (A decision is still needed on whether this is a bug.) Result:

## 4. Alerts
Timing: alerts are created by the job at API start and every 15 minutes. Owner and Manager can click "Check stock now" to run it immediately. Employees cannot, and must wait for the job.
4.1 Owner, Ingredients & Stock: waste or adjust Test Milk down to 3 (below its minimum of 5). Result:
4.2 Owner, Notifications, "Check stock now". Expected: a low-stock alert "Test Milk is at or below its minimum stock." appears. Click it again: no duplicate unread alert. Result:
4.3 Batch A (expires today): in the same check, expect an expiring alert for Test Milk batch A ("approaching expiry"), and an expired-batch write-off after the day ends (this one cannot be checked within the session). Result:
4.4 "Mark as read" on one alert. Expected: it shows as read and the count drops. Result:
4.5 Employee, Notifications (no "Check stock now" button). Expected: the alerts are visible within about 15 minutes of the condition arising, or at the next API start. Result:
4.6 Wait up to 15 minutes without clicking anything after creating a new low-stock condition (for example Test Beans to 0). Expected: an alert appears for the Employee. Result:

## 5. Role restrictions (shopPermissions.ts)
Hidden menu entries are presentation only. For each blocked entry, also open the URL directly (hash route) and, where the page loads, confirm that actions fail with an access error.

5.1 Employee sidebar. Expected visible: Dashboard, Point of Sale, Orders, Notifications, Ingredients & Stock, My Restock Requests, Record waste, My Attendance, My Schedule, My Profile. Expected hidden: Restock Requests (review), Receive Stock, Suppliers, Drinks & Recipes, Sales Overview, Best Sellers, Employee Accounts, Staff Attendance, Staff Schedules, Shop Settings, Audit Logs, Adjustments, Transfer Ownership. Result:
5.2 Employee direct URLs: #/app/sales, #/app/drinks, #/app/restock-history, #/app/staff, #/app/shop-settings, #/app/audit-logs, #/app/adjustments, #/app/suppliers, #/app/transfer-ownership. Expected: none shows its page, and no data is shown. Result:
5.3 Employee, Orders: no Cancel and no Refund controls. Ingredient and batch lists show no unit costs. Result:
5.4 Employee must be able to: place a POS order, start preparing and serve, record waste (success notice only after the API confirms), submit a restock request, and view notifications. Result:
5.5 Manager sidebar. Expected visible: everything above except Shop Settings and Transfer Ownership; includes Sales Overview, Drinks & Recipes, Receive Stock, Suppliers, Restock Requests, Employee Accounts, Audit Logs. Result:
5.6 Manager direct URLs: #/app/shop-settings, #/app/transfer-ownership. Expected: not accessible. Result:
5.7 Manager, Employee Accounts: the invite form offers EMPLOYEE only (no MANAGER option). A manager cannot change or disable an Owner or another Manager, nor promote themselves. Result:
5.8 Manager must be able to: cancel an order, confirm a refund, adjust stock, receive a delivery, review a restock request, edit drinks and recipes, open Sales Overview and Best Sellers. Result:
5.9 Owner only: Shop Settings and Transfer Ownership (via Shop Settings) are visible, and manager invitations can be created. Result:

## 6. Reports (FE-03, FE-04, FE-05)
6.1 Owner, Sales Overview. Expected: the money column headers carry the shop currency (Gross, Net, Refunds); the totals match the served and refunded orders from step 2. Result:
6.2 Choose only "From" and apply. Expected: a clear message "Choose a start and end date" and no generic error. Result:
6.3 Best Sellers & Trends: money headers show the currency. The sales report shows payment methods as labels (for example "Bank transfer" or "GCash", not codes). Result:

## FE fix to step map
| Fix | Verified by |
|---|---|
| FE-01 randomUUID fallback | 2.5 (also 2.3) |
| FE-02 refund guard and label | 2.10, 2.11 |
| FE-03 report currency | 6.1, 6.3 |
| FE-04 one-sided date filter | 6.2 |
| FE-05 payment method label | 6.3 |
| FE-06 receipt currency and "Not recorded" | 2.3, 2.12 |
| DB-04 runtime duplicate receipt | 3.1, 3.2 |

## Failure report template
- Step:
- Role:
- Expected:
- Actual:
- Steps to reproduce:
- Browser and device (and whether HTTP or HTTPS):
- Screenshot (no real data):
