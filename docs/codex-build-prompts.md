> Historical multi-shop build plan. For current scope and release priorities, see [Single-shop decision](adr/0004-single-shop-scope.md).

# Codex build prompts for Coffee Management (Cafenet-app)

How to use this file:

1. Do Step 0 once, yourself (not Codex).
2. Then copy ONE prompt at a time into Codex, with the Cafenet-app folder open.
3. After each prompt: read Codex's summary, run the app, try the feature, then commit. Only then paste the next prompt.
4. Suggested effort: **High** for prompts 1, 3, 7, 8 and 10 (database, permissions, money, stock). **Medium** for the rest.
5. If a step fails twice at Medium, rerun it at High. Do not paste two prompts at once.

---

## Step 0 — before Codex (you do this)

1. Open the review doc "Twelve POS (old) vs Coffee Management: what to keep and what to update", use **Export → Markdown**, and save it in the repo as `docs/old-system-review.md`.
2. Save this file in the repo as `docs/codex-build-prompts.md`.
3. Commit both: `git add docs && git commit -m "Add old-system review and build prompts"`.
4. Make sure `pnpm install` has run and `apps/api/.env` exists, and that `pnpm typecheck`, `pnpm lint`, `pnpm build` pass before you start. If they don't pass now, fix that first (prompt 0 below).

### Decisions already made (change them here before you start, if you disagree)

These answer the "open decisions" at the end of the review. The prompts below assume them.

- D1. A drink size (variant) can only be active for sale if it has at least one recipe item.
- D2. In-progress orders are not edited. To fix a mistake, cancel (with a reason) and ring it up again.
- D3. Employees see the shop's orders for the current business day (in the shop's timezone) plus their own past orders. Owners and Managers see all orders.
- D4. Minimum password length is 12 characters (same as the account CLI). Forgot-password by email is not built yet.
- D5. Inventory alerts go to everyone in the shop with `notifications.view`. Restock-request alerts go only to people with `restockRequests.review`.
- D6. No drink images for now.
- D7. No automatic data deletion for now; retention is decided later.

---

## Prompt 0 — only if checks fail before you start

```
Read AGENTS.md and README.md. Run pnpm typecheck, pnpm lint, pnpm build and the API tests. Fix only what makes them fail. Do not add features or refactor. Report each check as passed, fixed, or not run, with the reason.
```

---

## Prompt 1 — shop scoping migration (effort: High)

```
Read AGENTS.md, README.md, docs/roles-and-features.md, docs/old-system-review.md (sections "Data model changes" and "Rules for whoever implements this"), apps/api/src/database/AGENTS.md, apps/api/src/database/MULTI_MERCHANT.md and all files in apps/api/src/database/migrations.

Task: create migration 004 that makes every operational table belong to a shop. Do not edit migrations 001-003 (the runner checksums them).

Requirements:
- Add shop_id BIGINT NOT NULL REFERENCES shops(shop_id) to: ingredients, suppliers, restocks, drinks, orders, stock_movements, attendance, schedules, restock_requests, notifications. Add nullable shop_id to audit_logs (NULL = platform-level action).
- Child tables (restock_items, ingredient_batches, drink_variants, recipe_items, order_items, payments, refunds, order_status_history, schedule_assignments, restock_request_items, notification_recipients) must not be able to point at a parent from another shop. Use the composite foreign key pattern migration 003 already uses (UNIQUE (shop_id, id) on the parent and FOREIGN KEY (shop_id, parent_id) on the child), adding shop_id to the child where that is needed to express it.
- recipe_items: the ingredient and the drink variant must belong to the same shop.
- Replace global uniqueness with per-shop uniqueness: ingredients (shop_id, name), drinks (shop_id, name), orders (shop_id, order_number). Keep case-insensitive uniqueness where it already exists.
- Add indexes for the common filters: (shop_id, created_at) on orders and stock_movements, (shop_id, is_active) on ingredients and drinks, (shop_id, status) on restock_requests.
- Keep units global. Do not touch users, sessions, roles, platform tables or shop tables.
- There is no business data yet, so NOT NULL can be added directly. Do not add seed data.

Then:
- Update apps/api/src/database/MULTI_MERCHANT.md, the database README, and the AGENTS.md sentence that says operational tables stay single-shop.
- Run the migration against a disposable PostgreSQL database (not coffee_inventory_qa), then run pnpm --filter api db:check, pnpm typecheck, pnpm lint, pnpm build and the API tests.
- Write a short SQL check that proves a recipe item cannot link a Shop A variant to a Shop B ingredient, and that two shops can both have an ingredient called "Whole milk".
- Report what passed and what you could not run.
```

---

## Prompt 2 — shop-scoped routing and My Profile / Change Password (effort: Medium)

```
Read AGENTS.md, docs/roles-and-features.md, docs/old-system-review.md (row A8 and "Rules for whoever implements this"), apps/api/src/app.ts, apps/api/src/routes.ts, apps/api/src/auth/*, apps/api/src/app/controllers/auth.ts, apps/web/src/services/api.ts, apps/web/src/controllers/workspaceNavigation.ts, and the existing MyProfilePage.tsx and ChangePasswordPage.tsx placeholders.

Part A - routing support (no new business features):
- The router in app.ts matches exact paths only. Add support for path parameters such as /shops/:shopId/ingredients, keeping it small and typed. No Express or router library.
- Add a tiny helper that shop-scoped handlers use: read shopId from the path and call requireShopPermission(userId, shopId, permission). Document the pattern in the controllers README.

Part B - self-service account (row A8):
- GET /me/profile and PATCH /me/profile: first name, last name, middle name, email. Email stays unique case-insensitively; changing email requires the current password.
- POST /me/password: current password + new password (minimum 12 characters, same rule as create-account). On success, revoke every other session of this user and keep the current one.
- Wrong current password returns 400 with a plain message; count it against the existing login limiter so it cannot be brute-forced.
- Write an audit_logs row for profile and password changes (shop_id NULL, no password or hash in old/new values).
- Build MyProfilePage and ChangePasswordPage using the same form style as the redesigned LoginPage (field errors, show/hide password, disabled button with spinner while saving, success message).

Tests: add API tests for wrong current password, short password, duplicate email, other sessions revoked. Run pnpm typecheck, pnpm lint, pnpm build and the API tests. Update the owning READMEs. Report what passed and what you could not run.
```

---

## Prompt 3 — staff: invitations and memberships (effort: High)

```
Read AGENTS.md, docs/roles-and-features.md, docs/old-system-review.md (rows A4-A6 and "New requirements" item 4), apps/api/src/auth/shopPermissions.ts, migration 003 (shop_invitations, shop_memberships) and the EmployeeAccountsPage placeholder.

Build staff management for one shop:
- GET /shops/:shopId/members (staff.manageEmployees): list members with name, email, role, status.
- POST /shops/:shopId/invitations: email + role. MANAGER invitations need staff.manageManagers (Owner only). EMPLOYEE invitations need staff.manageEmployees. Generate a random token, store only its SHA-256 hash, expire after 7 days. Reject if the email is already an active member.
- Email sending is not set up yet: return the one-time invitation link in the API response to the inviter only, and show it once in the UI with a copy button and a note that it expires in 7 days. Never log it. Leave a single clearly named function where real email sending will plug in later.
- GET /invitations/:token (public): shop name, role, whether the email already has an account. POST /invitations/:token/accept: if the email has an account, require sign-in as that account; otherwise take first name, last name and password (12+ chars) and create the user. Create the membership in one transaction and mark the invitation ACCEPTED.
- DELETE (revoke) a pending invitation.
- PATCH /shops/:shopId/members/:membershipId: change role or disable/re-enable. Managers can only act on Employees. Nobody can change or disable their own membership. The OWNER role cannot be given or removed here (ownership transfer is a later step). Disabling must end that user's access to this shop immediately (requireShopPermission already checks status ACTIVE).
- Never delete users or memberships.
- Audit every invitation, acceptance, revoke, role change and disable with shop_id set.
- Build EmployeeAccountsPage (list, invite form, pending invitations, role/disable actions shown only when allowed) and a public Accept Invitation page.

Tests: a Manager cannot invite a Manager; a Manager cannot disable another Manager; nobody can disable themselves; an expired or revoked token fails; a member of Shop A gets 404 on Shop B's member list; a disabled member gets 404/403 afterwards. Run all checks and report.
```

---

## Prompt 4 — ingredients, units and suppliers (effort: Medium)

```
Read AGENTS.md, docs/roles-and-features.md, docs/old-system-review.md (rows I1-I3 and the "Data integrity" rules), .agents/skills/coffee-data-integrity/SKILL.md, and the InventoryPage and SuppliersPage placeholders.

Build:
- GET /units (authenticated): the global unit list.
- Ingredients for a shop: list (inventory.view), create/edit/archive (inventory.manage). Fields: name, unit, minimum_stock, target_stock. Stock, cost and expiry are NOT ingredient fields; they come from batches (later step).
- The list returns for each ingredient: on-hand quantity = sum of quantity_remaining of non-expired batches, nearest expiry date, and a computed status: OUT_OF_STOCK (0), LOW (<= minimum_stock), EXPIRING (a batch expires within 5 days, shop timezone), EXPIRED (has expired batches with quantity left), AVAILABLE. Status is computed in the query, never stored.
- Employees must not receive cost fields. Only inventory.manage gets costs.
- Archiving an ingredient used by an active recipe is refused with a message naming the drinks.
- Suppliers: list/create/edit/archive (suppliers.manage).
- Build InventoryPage (summary counts like the old dashboard: Available, Low/Expiring, Out of stock, Expired; searchable table; add/edit/archive dialogs for managers; read-only for employees) and SuppliersPage.

Tests: per-shop isolation (Shop A cannot see or edit Shop B's ingredient by ID), cost hidden from employees, archive refused while used by a recipe (create the recipe row directly in the test). Run all checks and report.
```

---

## Prompt 5 — restocks into batches and restock requests (effort: Medium)

```
Read AGENTS.md, docs/roles-and-features.md, docs/old-system-review.md (rows I4 and I9), .agents/skills/coffee-data-integrity/SKILL.md, and the RestockHistoryPage, RestockRequestsPage and MyRestockRequestsPage placeholders.

Build:
- POST /shops/:shopId/restocks (inventory.receive): supplier (optional), received date, reference number, notes, and items (ingredient, quantity, unit cost, expiry date, optional batch code). In ONE transaction create the restock, its items, one ingredient_batches row per item, and one RESTOCK stock_movements row per batch. Expiry date is required. Reject past expiry dates.
- GET restock history with items, who received it, and per-ingredient batch list.
- Restock requests: employees create a request with items and notes (restockRequests.create) and see their own; reviewers (restockRequests.review) list all, approve or reject with notes. Approving does not change stock; it can prefill a restock form.
- Create notifications of type RESTOCK_REQUEST for reviewers and RESTOCK_RECEIVED where appropriate (decision D5).
- Audit restocks and request decisions.
- Build the three pages. The restock form works like the old Restock Cart: search ingredients, add rows, enter quantity and expiry per row.

Tests: a restock with one bad item saves nothing; two restocks of the same ingredient create two separate batches with their own expiry; an employee cannot post a restock. Run all checks and report.
```

---

## Prompt 6 — menu: drinks, sizes and recipes (effort: Medium)

```
Read AGENTS.md, docs/roles-and-features.md, docs/old-system-review.md (rows M1-M3 and P3), and the DrinksRecipesPage placeholder.

Build (menu.manage for changes; pos.use can read the active menu):
- Drinks: name, description (subtitle), category, active flag. Unique name per shop.
- Variants (sizes): name such as "12 oz" or "16 oz", selling price, active flag. Any number per drink.
- Recipe items per variant: ingredient from the same shop + quantity in that ingredient's unit. Show the unit next to the field.
- Decision D1: a variant can only be active if it has at least one recipe item. Enforce in the API.
- Archive instead of delete for drinks and variants.
- GET /shops/:shopId/menu for the POS: active drinks with active variants, prices, and for each variant whether it can be made right now (all recipe ingredients have enough non-expired stock for one cup).
- Audit menu and price changes.
- Build DrinksRecipesPage: list by category, drink editor with sizes and a recipe grid per size.

Tests: cannot activate a variant without recipe items; cannot add a recipe item using another shop's ingredient; price must be >= 0. Run all checks and report.
```

---

## Prompt 7 — POS order transaction and receipt (effort: High)

```
Read AGENTS.md, docs/roles-and-features.md, docs/old-system-review.md (rows P1-P5, P13 and section 11 of the old guide as summarized there), .agents/skills/coffee-data-integrity/SKILL.md, .agents/skills/coffee-ui-review/SKILL.md, and the POSPage placeholder.

Build POST /shops/:shopId/orders (pos.use):
- Body: lines (variant, quantity, notes), optional order-level discount, payment (method CASH/GCASH/MAYA/CARD/BANK_TRANSFER, amount tendered, reference number for non-cash).
- In ONE transaction: lock the needed batches (SELECT ... FOR UPDATE), compute required quantity per ingredient from recipe_items x quantity, check enough non-expired stock, deduct FEFO (earliest expiry first, skip expired), write ORDER_USAGE stock_movements linked to order_item_id, create the order (status PLACED) with order_items using name snapshots and server-side prices, create the payment (COMPLETED), and write order_status_history.
- Prices come from the database, never from the request. Totals must satisfy the CHECK constraints in migration 001.
- Order numbers are sequential per shop and per business day, e.g. 20261125-0001, safe under concurrent requests.
- Blocking errors (insufficient, expired, inactive variant) return 409 with which ingredient and how much is missing. Low stock after the order returns a warning in the success response.
- Change for cash = tendered - total; reject tendered < total.
- GET /shops/:shopId/orders/:orderId/receipt: shop name/address, order number, date/time in shop timezone, cashier name, lines, discount, total, payment method, change.
- Build POSPage: category tabs + search, drink tiles with size buttons and prices, unavailable tiles disabled with the reason, cart with quantity steppers and notes, payment panel, submit with spinner, printable receipt view.

Tests (against a disposable database): two concurrent orders for the last cup - exactly one succeeds; deduction takes the earliest-expiry batch first; an expired batch is never used; a failed order leaves stock unchanged; price tampering in the request is ignored. Run all checks and report.
```

---

## Prompt 8 — order board, statuses, cancel and refund (effort: High)

```
Read AGENTS.md, docs/roles-and-features.md, docs/old-system-review.md (rows P6-P12), .agents/skills/coffee-data-integrity/SKILL.md, and the OrdersPage placeholder.

Build:
- GET /shops/:shopId/orders with filters (status tabs All/Placed/Preparing/Served/Cancelled, date: today/yesterday/this week/custom, search by cashier or drink) and pagination. Decision D3: employees see today's shop orders plus their own past orders; orders.cancel holders see all.
- Status changes: PLACED -> PREPARING -> SERVED (orders.prepare). Record served_by and served_at. Write order_status_history every time. Reject invalid transitions.
- Cancel (orders.cancel, Owner/Manager only): reason required; allowed from PLACED or PREPARING. For PLACED orders, restore reserved, unused quantities to their original batches. For PREPARING orders, the manager records the quantity confirmed unused and safe to return per original deduction (default zero), with a reason. Consumed, discarded or uncertain quantities stay deducted. Record their disposition in the cancellation history without a second stock deduction. Never restore more than the original deduction or make expired stock available. Commit the disposition, positive compensating movements linked to the original order items and batches, status and history in one transaction. If a completed payment exists, also create a refund for the full amount (refunds.approve) - or refuse the cancel if the user lacks refunds.approve.
- Decision D2: no editing of orders.
- No order deletion endpoint.
- Build OrdersPage: in-progress board with cards (drink, size, qty, notes, cashier, elapsed time), auto-refresh every 30 s plus a Refresh button, highlight orders older than 10 minutes; an order log table with the filters; receipt view. Employees never see Cancel.

Tests: an employee calling the cancel endpoint gets 403; cancelling before preparation restores the original batches; partial preparation restores only confirmed unused quantities and never deducts consumed stock twice; cancelling twice fails; SERVED cannot go back to PLACED. Run all checks and report.
```

---

## Prompt 9 — waste, adjustments and ingredient log (effort: Medium)

```
Read AGENTS.md, docs/roles-and-features.md, docs/old-system-review.md (rows I5-I7), .agents/skills/coffee-data-integrity/SKILL.md, and the AdjustmentsWastePage and IngredientLogsPage placeholders.

Build:
- POST waste (inventory.recordWaste, employees included): ingredient, quantity, type SPILLAGE or SPOILAGE, reason. Deduct FEFO from non-expired batches in one transaction; refuse if not enough.
- POST adjustment (inventory.adjust, Owner/Manager): a specific batch, signed quantity, reason required (stock count corrections, manual expiry write-off). quantity_remaining may never go below 0 or above quantity_received.
- GET ingredient log (inventory.view for employees limited to the last 7 days; inventory.manage sees all): every stock_movements row with date, type, ingredient, batch, quantity change, reason, who. Filters by ingredient, type, date. Paginated.
- Audit adjustments.
- Make the menu match: employees get a "Record waste" page; managers get "Adjustments & Waste" with both forms. Update workspaceNavigation.ts and docs/roles-and-features.md accordingly.

Tests: employee cannot post an adjustment; waste larger than stock is refused and changes nothing. Run all checks and report.
```

---

## Prompt 10 — scheduled expiry and stock alerts (effort: High)

```
Read AGENTS.md, docs/roles-and-features.md, docs/old-system-review.md (rows I8, F3, F4), .agents/skills/coffee-data-integrity/SKILL.md, and the NotificationsPage placeholder.

Build a server-side job, started by the API process (no new app, no cron library unless clearly justified):
- Every 15 minutes, and once at startup, for each ACTIVE shop in its own timezone: write off batches that expired (an EXPIRY movement bringing quantity_remaining to 0, recorded_by NULL), and create notifications for EXPIRED, EXPIRING (within 5 days), LOW_STOCK and OUT_OF_STOCK.
- Never create a duplicate open notification for the same shop + ingredient/batch + type; resolve notifications automatically when the condition clears (e.g. after a restock).
- Recipients per decision D5, using notification_recipients with read_at.
- The job must be safe if two API processes run it at once (use a PostgreSQL advisory lock).
- Endpoints: list my notifications (notifications.view), mark read, and a "Check now" action for inventory.adjust holders.
- Build NotificationsPage and a small alert banner in the workspace layout showing open critical (expired, out of stock) and warning (low, expiring) counts for the current shop.

Tests: running the job twice creates no duplicates; an expired batch is written off once; a restock resolves the low-stock notification. Run all checks and report.
```

---

## Prompt 11 — finance overview, best sellers, audit log (effort: Medium)

```
Read AGENTS.md, docs/roles-and-features.md, docs/old-system-review.md (rows F1, F5), and the SalesOverviewPage, BestSellersPage, ManagerDashboardPage, EmployeeDashboardPage and AuditLogsPage placeholders.

Build (finance.view unless noted):
- Sales overview for a date range in the shop timezone: gross sales, discounts, refunds, net sales, number of orders, cancelled count, average order value, sales by payment method. Revenue counts only SERVED orders with COMPLETED payments, minus refunds.
- Employee sales summary: orders and net sales per cashier.
- Best sellers: top drinks and sizes by quantity and by sales for the range.
- Manager dashboard: today's figures, open orders, open alerts. Employee dashboard: today's open orders, my orders today, alerts.
- Audit log (audit.view): searchable by action, person and date; paginated; shows old/new values readably. Shop-scoped only.
- All figures computed in SQL with NUMERIC; no floating point in the browser for money.

Tests: an in-progress order is not counted as revenue; a refunded order is subtracted; Shop A totals exclude Shop B. Run all checks and report.
```

---

## Prompt 12 — attendance, schedules, leave (effort: Medium)

```
Read AGENTS.md, docs/roles-and-features.md (attendance, schedule and leave rows), docs/old-system-review.md ("New requirements" item 10), and the MyAttendancePage, MySchedulePage, StaffAttendancePage and StaffSchedulesPage placeholders.

Build:
- Clock in / clock out for the current shop (attendance.own). One open record per user per shop. My attendance history.
- Managers (attendance.manage): staff attendance by date range, and corrections with a required reason (audited).
- Schedules (schedules.manage): create shifts and assign members; employees (schedule.own) see their own upcoming shifts.
- Leave and overtime requests: add a migration for a leave_requests table (shop-scoped, type LEAVE/OVERTIME, dates, reason, status PENDING/APPROVED/REJECTED/CANCELLED, reviewer and notes). Employees create and cancel their own (leave.own); managers review (leave.review). Add the menu pages.

Tests: cannot clock in twice; employee cannot see others' attendance; corrections are audited. Run all checks and report.
```

---

## Prompt 13 — shop owner registration and platform review (effort: High)

```
Read AGENTS.md, docs/roles-and-features.md, docs/old-system-review.md ("New requirements" items 2, 3, 11), docs/adr/0002 and 0003, the RegisterPage, ShopStatusPage and super-admin pages.

Build:
- Public owner sign-up: name, email, password (12+), acceptance of Terms and Privacy Policy (store the time and version accepted), and human verification. Use Cloudflare Turnstile with keys from environment variables; if keys are missing in development, verification is skipped only when NODE_ENV is development, and this is logged once at startup.
- Email verification: store a hashed token with expiry. Deliver verification links to a local email inbox in development. Configure mail delivery through environment variables. Keep verification tokens and links out of application logs in every environment. Unverified users can sign in but cannot submit a shop.
- Shop application: create a DRAFT shop (name, slug, description, contact email, phone, address, timezone, currency) with the user as OWNER; edit while DRAFT or CHANGES_REQUESTED; submit -> PENDING_REVIEW.
- Platform admin (platform_administrators only): application queue, shop detail with review history, approve -> ACTIVE, request changes -> CHANGES_REQUESTED, suspend -> SUSPENDED, reactivate -> ACTIVE. Every decision writes shop_reviews with a required reason and an audit row (shop_id set, platform action).
- Rate-limit sign-up and verification endpoints per IP and per email.
- Replace the "Opens soon" Register page with the real form, keeping the current split layout and form style. ShopStatusPage shows the application state and the reviewer's reason.

Tests: platform admin access does not grant shop permissions; an owner cannot approve their own shop; a non-admin gets 404 on admin endpoints; verification token reuse fails. Run all checks and report.
```

---

## Prompt 14 — shop settings, ownership transfer, storefront (effort: Medium)

```
Read AGENTS.md, docs/roles-and-features.md (shop.settings, storefront.publish, ownership.transfer), docs/old-system-review.md ("New requirements" items 7-9) and migration 003 (shop_page_versions, shop_publications).

Build:
- Shop settings (shop.settings, Owner): name, description, contact, address, timezone, currency, expiring-soon days (default 5), order-delay highlight minutes (default 10). Add columns in a new migration if needed, and make steps 8 and 10 read these settings instead of the fixed 5 and 10.
- Ownership transfer (ownership.transfer): to an active Manager of the same shop, confirmed with the owner's password; in one transaction the Manager becomes OWNER and the old owner becomes MANAGER. Audited.
- Storefront (storefront.publish): edit page settings (headline, about text, opening hours, which menu categories to show) as a new shop_page_versions row; publish sets shop_publications. Public page at /#/shops/:slug shows only the published version and the active menu names and prices. Never show stock, costs, recipes or staff. Suspended or closed shops are not shown.

Tests: a Manager cannot change settings or publish; transfer to a non-manager fails; a draft version is not public until published. Run all checks and report.
```

---

## After every step — your checklist

- Codex reports typecheck, lint, build and API tests as passed (not "should pass").
- You tried the feature yourself in the browser as Owner, Manager and Employee accounts from the account CLI.
- `docs/roles-and-features.md` status column was updated for what was built.
- You committed before pasting the next prompt.
