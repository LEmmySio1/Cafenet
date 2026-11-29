# Twelve POS (old) vs Coffee Management: what to keep and what to update

## Acceptance scenarios from the original guide

Pages 16–17 of *Twelve POS Role & Feature Guide* supply four scenarios for the planned features. Run each in one shop with a second shop present to verify isolation.

- **Routine sale (Prompts 6–8).** A cashier selects a database-backed variant. Payment, order lines and dated batch deductions commit together. The receipt can be reprinted and the employee who served the order is recorded.
- **Low stock (Prompts 4, 5, 7 and 10).** Enough stock for the cart permits the sale with a warning. Insufficient usable stock blocks the whole order. Staff can request replenishment. Receiving the delivery creates a new batch with its own expiry.
- **Spillage or spoilage (Prompt 9).** An employee records the quantity and reason. The batch balance and signed stock movement agree, and the manager can identify the employee and time.
- **Expired stock (Prompts 7 and 10).** Checkout excludes the expired batch even before the scheduled job runs. Repeating the job writes off that batch once while fresh batches of the same ingredient remain available.

The old guide's Orders & Attendance screen attributes sales to employees (p. 8). CafeNet needs separate clock records to establish hours worked (Prompt 12). Purchase orders, expenses, shift reconciliation and saved reports appear in the [role matrix](roles-and-features.md) but have no dedicated implementation step in the current [build plan](codex-build-prompts.md).

Nov 25, 2026 · Lemuel Sio

## Context

Most of the old Twelve POS workflows carry over, but every one of them must be rebuilt on the server, scoped to a shop, and checked against per-shop permissions. The old app's logic (recipe deduction, stock checks, statuses, receipts) is a good functional reference; its storage, accounts and permission handling are not.

**Old system (Twelve POS & Inventory System Guide, PDF):**

- One café (Twelve Coffee Roastery), browser-only app. All data lived in the browser's localStorage, so nothing was shared across devices and clearing the browser erased everything.
- Two roles: Admin and Employee. "Manager" was treated as Admin.
- Demo accounts seeded in code (admin / admin123, employee / employee123). Username login, passwords stored in plain browser storage.
- No sign-up and no self-service: users could not edit their own profile or change their own password. Only an Admin could create, re-role or delete accounts.
- Menu of 30 drinks hard-coded in the POS; 12 oz and 16 oz sizes with a fixed ₱20 upcharge.
- Permissions enforced only in the UI, with known leaks (Section 13 of the PDF).

**New system (Coffee Management, repo `D:\Programming\Cafenet-app`):**

- Multi-shop platform. Independent coffee shops apply, a platform administrator approves them, and each shop gets its own workspace and later a public page.
- pnpm monorepo: `apps/api` (Node `http` + TypeScript + PostgreSQL via `pg`, raw parameterized SQL, numbered migrations, no Express/ORM/JWT) and `apps/web` (React 19 + Vite + TypeScript, hash routing).
- Server sessions (opaque bearer token, hashed in DB, 8-hour expiry), scrypt password hashes, email login, login rate limit.
- Per-shop roles OWNER / MANAGER / EMPLOYEE in `shop_memberships`; platform administrators in a separate table. Permission matrix in `apps/api/src/auth/shopPermissions.ts` (authoritative) and documented in `docs/roles-and-features.md`.
- Most business features exist only as database tables and placeholder menu pages; the only working API routes today are `GET /health`, `POST /auth/login`, `POST /auth/logout`, `GET /me`.

**How to read the review below.** Every old feature gets one verdict:

- **Keep** — the behavior is right; rebuild it server-side as described.
- **Keep + change** — the idea is right; specific rules change (listed).
- **Replace** — a different mechanism does the same job.
- **Drop** — not carried over (reason given).
- **Fix** — an old bug or limitation that the new build must not repeat.

## Role mapping

The old Admin splits into two shop roles (Owner and Manager) plus a separate platform role; the old Employee stays Employee but loses a few controls it wrongly had.

| Old role | New role | Where it lives | Key differences |
| --- | --- | --- | --- |
| Admin (owner) | OWNER | `shop_memberships.role = 'OWNER'` | Everything a Manager can do, plus shop settings, storefront publishing, appointing/removing managers, transferring ownership. Exactly one owner per shop. |
| Admin (acting as manager) | MANAGER | `shop_memberships.role = 'MANAGER'` | Runs daily operations: inventory, restock, menu/recipes, finance view, staff (employees only), audit log. Cannot touch shop settings, storefront, other managers, or ownership. |
| Employee (barista / cashier) | EMPLOYEE | `shop_memberships.role = 'EMPLOYEE'` | POS, mark orders served, view stock, record waste/spillage/spoilage, request restock, own attendance/schedule/leave. Cannot cancel, edit or delete orders, restock directly, or see costs. |
| (did not exist) | Platform administrator | `platform_administrators` table | The system developer only. Reviews shop applications, requests changes, suspends/reactivates shops. Does not get any shop role automatically. Created only through the CLI `pnpm --filter api account:create`, never from the web. |
| (did not exist) | Visitor / customer | no membership | Public pages now; later published shop pages and pickup ordering. Never sees shop internals. |

Rules that follow from this:

1. One user account (one email) can belong to several shops, with a different role in each. The role is per membership, not per user.
2. The legacy `users.role_id` column (from migration 001) is compatibility only and is always EMPLOYEE. Never use it for permissions.
3. Every shop-scoped API handler calls `requireShopPermission(userId, shopId, permission)`. Non-members get 404 (so shop IDs cannot be probed); members without the permission, or members of a shop that is not ACTIVE, get 403.
4. Finance and HR are permissions of Owner/Manager, not separate logins.

## Feature-by-feature review

Nearly every old workflow is kept, but with changed rules; only seeded demo accounts and permanent order deletion are dropped, and every limitation listed in the PDF's Section 13 becomes a required fix. Every row is shop-scoped: each query filters by the shop ID from the request path.

### Accounts and access

| # | Old feature (PDF section) | Verdict | What the new system does | Permission | Existing table(s) |
| --- | --- | --- | --- | --- | --- |
| A1 | Username + password sign-in (3.1) | Replace (done) | Email + password, scrypt hash, server session, 8 h expiry, 5 failed tries per email per 15 min, same generic error for wrong email or password. | public | `users`, `sessions` |
| A2 | Session kept in localStorage after refresh (3.1) | Replace (done) | Token is held in memory; reload or closing the tab signs out. Sign-in page tells the user this. | — | `sessions` |
| A3 | Seeded demo accounts admin/admin123, employee/employee123 (3.1) | Drop | No accounts or sample data in code or migrations. QA accounts are made with the `account:create` CLI. | — | — |
| A4 | Admin creates accounts with a username and password (3.1) | Replace | Owner/Manager sends an email invitation with a role (MANAGER only by Owner; EMPLOYEE by Owner or Manager). Invitee sets their own password on accept. Invitation token stored hashed, expires, can be revoked. | `staff.manageEmployees`, `staff.manageManagers` | `shop_invitations`, `shop_memberships` |
| A5 | Admin changes a user's role (3.1) | Keep + change | Changes the membership role in this shop only. Managers can only manage Employees. Owner role changes only through ownership transfer. Audit every change. | same as A4 | `shop_memberships`, `audit_logs` |
| A6 | Admin deletes a user; cannot delete self (3.1) | Keep + change | Disable the membership (status DISABLED), never delete the user row, because orders, stock movements and audit rows reference it. A user cannot disable their own membership; the last Owner cannot be removed. Disabling should end that user's access to the shop immediately. | same as A4 | `shop_memberships` |
| A7 | Password at least 6 characters; duplicate usernames rejected (3.1) | Keep + change | Minimum length raised (currently enforced by the CLI); emails unique case-insensitively (`users_email_case_insensitive` index exists). | — | `users` |
| A8 | Users cannot edit their own account (whole old app) | Fix (new feature) | Every user gets My Profile (name, email), Change Password (needs current password), and Sign out. Changing password should revoke other sessions. | authenticated | `users`, `sessions` |
| A9 | Sidebar with Operations / Logs / Finance / Admin groups, collapsible, identity in footer (3.2) | Keep + change (partly done) | Workspace layout exists; menu is built from `/me` permissions instead of a hard-coded role check. Users in several shops pick a workspace first. | — | — |

### Point of sale and orders

| # | Old feature (PDF section) | Verdict | What the new system does | Permission | Existing table(s) |
| --- | --- | --- | --- | --- | --- |
| P1 | POS: browse/search drinks, choose size, quantity, notes, cart (4.1, 9.1) | Keep + change | Same flow, but the menu comes from the shop's own `drinks` and `drink_variants` in the database (not a hard-coded 30-drink list). Sizes are variants with their own prices, not a fixed ₱20 upcharge. One order holds many lines (`order_items`), instead of one order per cart line. | `pos.use` | `drinks`, `drink_variants`, `orders`, `order_items` |
| P2 | Stock check before submit: missing, archived, expired, insufficient blocks; low stock warns (4.1, 11) | Keep + change | Check runs on the server inside the same database transaction that saves the order and deducts stock, so two cashiers cannot oversell. Expired and insufficient block; low stock warns. | `pos.use` | `recipe_items`, `ingredient_batches` |
| P3 | Drink with no recipe can still be sold, no deduction (4.1) | Fix | Decide and enforce one rule: recommended that a variant without recipe items cannot be activated for sale (or must be explicitly marked "no stock tracking"). | `menu.manage` | `recipe_items` |
| P4 | Ingredient deduction from one aggregate quantity (11) | Keep + change | Deduct from dated batches, earliest expiry first (FEFO), skipping expired batches. Each deduction writes a `stock_movements` row of type ORDER_USAGE linked to the `order_item_id`. | `pos.use` | `stock_movements`, `ingredient_batches` |
| P5 | Payment not recorded; receipt shows order value only (7.2) | Fix (new) | Record payment method (CASH, GCASH, MAYA, CARD, BANK_TRANSFER), amount, reference number; support discounts and tax fields already in `orders`. | `pos.use` | `payments` |
| P6 | Order statuses In Progress → Served / Cancelled (4.2) | Keep + change | Statuses are PLACED → PREPARING → SERVED, or → CANCELLED. Every change writes `order_status_history` with who and when. | `orders.prepare` | `orders`, `order_status_history` |
| P7 | In-progress board, auto-refresh every 30 s, highlight orders over 10 min (4.2) | Keep | Same board. 30 s polling is fine to start; the 10-minute highlight can become a shop setting later. | `orders.view`, `orders.prepare` | `orders` |
| P8 | Employees could Serve/Edit/Cancel from the cards (4.2, 13) | Fix | Employees may mark Preparing/Served only. Cancel needs `orders.cancel` (Owner/Manager). Enforced on the server, not just hidden in the UI. | `orders.prepare`, `orders.cancel` | — |
| P9 | Admin edits an in-progress order's quantity/size/notes (7.1) | Keep + change | Only while PLACED (not yet being prepared). Editing must reverse the old deductions and apply new ones in one transaction, and recompute totals. Alternative simpler rule: cancel and re-ring. Pick one. | `orders.cancel` | `stock_movements` |
| P10 | Cancel with a reason (7.1) | Keep + change | Reason required. Cancellation must restore unused ingredients to the batches they came from (the old helper existed but was never called). If paid, a refund must be recorded. | `orders.cancel`, `refunds.approve` | `orders`, `refunds`, `stock_movements` |
| P11 | Admin permanently deletes an order (7.1) | Drop | Orders are never deleted; they are cancelled. Deleting breaks sales totals, stock history and audit. | — | — |
| P12 | Orders & Attendance search by employee/drink, date filters, status tabs (7.1, 10.1) | Keep + change | Same filters, done with server-side queries and pagination. Employees see orders of their shop (decide whether to limit to own orders/shifts; the old app did not). | `orders.view` | `orders` |
| P13 | Printable receipt (7.2) | Keep + change | Receipt shows shop name and details from `shops`, order number, cashier, lines, discount, tax, total, payment method, and cancellation/refund info. | `orders.view` | `orders`, `payments` |

### Inventory

| # | Old feature (PDF section) | Verdict | What the new system does | Permission | Existing table(s) |
| --- | --- | --- | --- | --- | --- |
| I1 | Inventory dashboard: counts of Available, Low/Expiring, Out of Stock, Expired; searchable table (5.1, 9.2) | Keep + change | Same dashboard, with totals computed from batches. Employees do not see cost per unit (old app leaked it). | `inventory.view` | `ingredients`, `ingredient_batches` |
| I2 | Add/edit/archive ingredient with name, icon, stock, unit, cost, expiry (5.1) | Keep + change | Ingredient holds name, unit, minimum stock, target stock. Stock, cost and expiry live on batches (from restocks), not on the ingredient. Archiving must be blocked or warned while an active recipe uses it. | `inventory.manage` | `ingredients`, `units` |
| I3 | Status rules: Low at 200 units, Expiring within 5 days (5.2, 11) | Keep + change | Low stock uses each ingredient's own `minimum_stock` instead of a fixed 200 (200 g and 200 pcs are not comparable). Expiring-soon days become a shop setting (default 5). | `inventory.view` | `ingredients` |
| I4 | Restock cart: add quantity, optional new expiry, replaces old expiry (6.1) | Keep + change | A restock creates a `restocks` record (supplier, reference, received by, date) with `restock_items` (quantity, unit cost), and each item creates a new `ingredient_batches` row with its own expiry. Old and new stock stay separate. | `inventory.receive` | `restocks`, `restock_items`, `ingredient_batches`, `suppliers` |
| I5 | Spillage / spoilage recorded by anyone (10.2) | Keep | Employees can record waste with quantity and reason; deducted from batches; written as SPILLAGE/SPOILAGE movement. | `inventory.recordWaste` | `stock_movements` |
| I6 | Expired write-off on the shared page, visible to Employees (10.2) | Fix | Expiry write-off is done automatically by the server job (I8) or manually only with `inventory.adjust`. | `inventory.adjust` | `stock_movements` |
| I7 | Ingredient log and per-ingredient history (10.2) | Keep + change | Built from `stock_movements` (immutable rows). The "first added" date comes from `ingredients.created_at`, not the last-updated time. | `inventory.view` | `stock_movements` |
| I8 | Validation at 11:59 PM via browser timer, on page load and focus (11) | Replace | A server-side scheduled job per shop (using the shop's timezone) marks expired batches, writes EXPIRY movements, and creates notifications. Runs even when no browser is open. Validation on demand stays as a button. | `inventory.adjust` | `notifications`, `stock_movements` |
| I9 | Employees request restock (not in old app; from the study) | New | Employee submits a restock request with items; Manager/Owner approves or rejects with notes. | `restockRequests.create`, `restockRequests.review` | `restock_requests`, `restock_request_items` |

### Menu and recipes

| # | Old feature (PDF section) | Verdict | What the new system does | Permission | Existing table(s) |
| --- | --- | --- | --- | --- | --- |
| M1 | Add/edit/archive drink with name, subtitle, price, category, image URL (6.2) | Keep + change | Each shop manages its own drinks. Drink names unique within a shop, not globally. Prices live on variants. Image upload/storage still to be decided. | `menu.manage` | `drinks`, `drink_variants` |
| M2 | Recipe amounts for 12 oz and 16 oz (6.2) | Keep + change | Recipe items per variant, any number of sizes the shop defines. Amount is in the ingredient's unit (same as old) — show the unit next to the field. | `menu.manage` | `recipe_items` |
| M3 | New drinks did not appear in POS (6.2, 13) | Fix | POS reads the same database menu the editor writes, so new active drinks appear immediately. | — | — |

### Finance, alerts, audit

| # | Old feature (PDF section) | Verdict | What the new system does | Permission | Existing table(s) |
| --- | --- | --- | --- | --- | --- |
| F1 | Finance overview: revenue, today's sales, order counts, cancelled, employee sales summary, sales log (8.1) | Keep + change | Revenue counts only SERVED orders with COMPLETED payments, minus refunds (old app counted in-progress orders). Add best sellers. | `finance.view` | `orders`, `payments`, `refunds` |
| F2 | No cash drawer, tax or refund handling (8.1, 13) | Fix (planned) | Shift reconciliation (expected vs counted cash), expenses, saved reports. | `finance.manage` | new tables needed |
| F3 | Notifications page with alert history capped at 500, alerts duplicated on each scan (8.2) | Keep + change | One open notification per ingredient/batch/type until resolved (no duplicates). Delivered to the right people via `notification_recipients`, with read state. | `notifications.view` | `notifications`, `notification_recipients` |
| F4 | Alert banner for everyone (8.2) | Keep | Banner shows open critical/warning alerts for the current shop. | `notifications.view` | `notifications` |
| F5 | Audit log, browser-stored, capped at 500, account actions missing (8.3) | Keep + change | Server-side, append-only, no cap, includes account and membership actions, shop status changes, and platform-admin actions. Old and new values as JSON. | `audit.view` | `audit_logs` |

## New requirements the old system never had

The biggest change is that every business record now belongs to one shop, and shops, owners and staff are created through self-service flows instead of a single seeded admin.

1. **Shop scoping (tenant isolation).** Every operational record (ingredients, units if shop-defined, suppliers, restocks, batches, drinks, variants, recipes, orders, payments, refunds, stock movements, attendance, schedules, restock requests, notifications, audit logs) carries a `shop_id`, and every query filters by it. A user in Shop A must never read or change Shop B's data, even by guessing IDs.
2. **Shop application and approval.** A prospective owner registers an account, creates a shop in DRAFT, fills in name, slug, contact email, phone, address, and submits it (PENDING_REVIEW). A platform administrator approves (ACTIVE), requests changes (CHANGES_REQUESTED, with a reason), or later suspends/reactivates. Each decision is a `shop_reviews` row with a required reason. Status values in migration 003: DRAFT, PENDING_REVIEW, CHANGES_REQUESTED, ACTIVE, SUSPENDED, CLOSED.
3. **Owner self-registration.** Public sign-up for shop owners only (employees join by invitation). Needs: email verification, human verification (CAPTCHA or equivalent) on sign-up, and acceptance of Terms and Privacy Policy. The Register page currently says "Opens soon" and collects nothing.
4. **Staff invitations.** Replace admin-created passwords with email invitations (`shop_invitations`: hashed token, role, expiry, PENDING/ACCEPTED/EXPIRED/REVOKED). An invitee with an existing account just accepts; a new invitee sets their name and password.
5. **Self-service account.** My Profile, Change Password, Sign out (everywhere). Optional later: forgot-password by email.
6. **Multiple shops per user.** Choose-workspace screen after sign-in (exists). The selected shop ID is part of every workspace URL and API path.
7. **Shop settings (Owner).** Name, contact, address, timezone (default Asia/Manila), currency (default PHP), expiring-soon days, order-delay highlight minutes.
8. **Ownership transfer (Owner).** Hand the shop to an existing Manager; the old owner becomes Manager. Audited.
9. **Public storefront (Owner).** Versioned shop page settings (`shop_page_versions`) and a published version (`shop_publications`). Shows only public info, never stock, costs, recipes or staff.
10. **HR features from the study.** Clock in/out (`attendance`), schedules (`schedules`, `schedule_assignments`), leave and overtime requests (no table yet).
11. **Platform administration.** Overview, application queue, shop detail with review history, suspend/reactivate. Platform admin access never grants a shop role.
12. **Privacy and data handling.** Cookie/storage notice, privacy policy, terms (pages exist), and data retention limits to be defined per record type.

## Data model changes

The single most important gap: the business tables from migration 001 have no `shop_id`, so they are still single-shop. Migration 003 added the multi-shop tables but did not scope the old ones. This must be fixed in a new migration (004) before any business feature is built.

**Tables that already fit (keep as is):** `users`, `sessions`, `platform_administrators`, `shops`, `shop_memberships`, `shop_invitations`, `shop_reviews`, `shop_page_versions`, `shop_publications`.

**Tables from 001 that need a `shop_id` (new migration, do not edit 001–003 because the runner checksums them):**

| Table | Change needed | Why |
| --- | --- | --- |
| `ingredients` | Add `shop_id`; change `UNIQUE (name)` to `UNIQUE (shop_id, name)` | Two shops can both have "Whole milk". |
| `suppliers` | Add `shop_id` | Each shop has its own suppliers. |
| `restocks` | Add `shop_id` | Deliveries belong to one shop. |
| `restock_items`, `ingredient_batches` | Scoped through parent, or add `shop_id` with composite foreign keys | Prevents a batch of Shop A being linked to an ingredient of Shop B. |
| `drinks` | Add `shop_id`; change `UNIQUE (name)` to `UNIQUE (shop_id, name)` | Each shop has its own menu. |
| `drink_variants`, `recipe_items` | Scoped through parent; recipe ingredient must belong to the same shop as the drink | Cross-shop recipe links must be impossible. |
| `orders` | Add `shop_id`; change `UNIQUE (order_number)` to `UNIQUE (shop_id, order_number)` | Order numbers restart per shop. |
| `order_items`, `payments`, `refunds`, `order_status_history` | Scoped through `orders` | — |
| `stock_movements` | Add `shop_id` (frequent filtered queries) | Ingredient logs and audit by shop. |
| `attendance`, `schedules`, `schedule_assignments` | Add `shop_id` | A person can work at two shops. |
| `restock_requests` (+ items) | Add `shop_id` | — |
| `notifications`, `notification_recipients` | Add `shop_id` | Alerts are per shop. |
| `audit_logs` | Add nullable `shop_id` (NULL for platform-level actions) | Shop audit vs platform audit. |
| `units` | Keep global (g, ml, pc seeded) unless shops need custom units | Shared reference data is fine. |
| `roles` + `users.role_id` | Leave for compatibility; do not use | Replaced by `shop_memberships.role`. |

Since no real business data exists yet, the migration can add `shop_id NOT NULL` directly. Use composite foreign keys like `(shop_id, ingredient_id)` where a child must match its parent's shop, the same pattern migration 003 already uses for memberships.

**New tables still needed:** leave/overtime requests, expenses, shift cash reconciliation, saved reports, shop settings fields (expiring-soon days, delay minutes) if not added as `shops` columns, email verification tokens, password reset tokens (if added), and data retention settings.

**Old data structures not to copy:** a single quantity and expiry on the ingredient, a `status` column stored on the ingredient (compute it instead), capped log arrays, and passwords stored outside a hash.

## Already built vs still to build

Sign-in, sessions, roles and the workspace shell are built; no business feature (POS, inventory, menu, finance, staff) has a working API yet.

**Built and verified:**

- API routes: `GET /health`, `POST /auth/login`, `POST /auth/logout`, `GET /me` (returns account, platform-admin flag, active memberships with their permissions).
- Session handling, login limiter, decoy hash for unknown emails, generic 401 messages. 5 API tests pass (`apps/api/src/foundation.test.ts`).
- Permission matrix and `requireShopPermission` helper.
- CLI `pnpm --filter api account:create`: platform administrator, owner of a new shop, or manager/employee of an existing shop.
- Migrations 001–003 with a checksum runner.
- Web: public portal (Home, About, Contact, Privacy, Terms, Sign In, Register placeholder, storage notice), choose-workspace page, shop-status page, workspace layout with a menu filtered by permissions. Menu items open placeholder pages.

**Suggested build order** (each step depends on the one before):

1. Migration 004: add `shop_id` scoping to the operational tables (see Data model changes). Update `apps/api/src/database/MULTI_MERCHANT.md` and AGENTS when done.
2. Self-service account: My Profile, Change Password (revokes other sessions).
3. Staff: invitations, accept flow, list/disable members, role changes, audit.
4. Ingredients, units, suppliers (`inventory.manage`, `suppliers.manage`).
5. Restocks into dated batches; restock requests (`inventory.receive`, `restockRequests.*`).
6. Menu: drinks, variants, recipes (`menu.manage`).
7. POS order transaction: validate, deduct FEFO, record payment, receipt (`pos.use`).
8. Order board, statuses, cancel with stock restore and refund (`orders.*`, `refunds.approve`).
9. Waste recording, controlled adjustments, ingredient log (`inventory.recordWaste`, `inventory.adjust`).
10. Scheduled expiry/low-stock job and notifications.
11. Finance overview and audit log pages.
12. Attendance, schedules, leave.
13. Shop registration with verification, platform-admin review queue.
14. Shop settings, ownership transfer, storefront publishing.

Registration (13) can move earlier if the goal is onboarding real shops first; until then shops are created by the CLI.

## Rules for whoever implements this

These come from the repo's `AGENTS.md` and README; any code written from this review (by a person or another AI) must follow them.

**Stack and structure**

- Use only the installed stack: pnpm workspaces, React 19 + Vite + TypeScript, Node `http`, PostgreSQL with `pg`. No Express, ORM, JWT, extra apps, or generic CRUD frameworks.
- Raw parameterized SQL only (`$1, $2`), never string-built queries.
- Schema changes go in a new numbered file under `apps/api/src/database/migrations/` (next is `004_...sql`). Never edit 001–003; the runner checksums applied migrations.
- Routes are declared in `apps/api/src/routes.ts` with access `'public' | 'authenticated' | Role[]`; controllers in `src/app/controllers`, SQL in `src/app/models`.
- Strict TypeScript: narrow untrusted input from `unknown`, no `any`. Match existing formatting (LF line endings, set by `.gitattributes`).

**Security and permissions**

- Every shop-scoped endpoint calls `requireShopPermission(userId, shopId, permission)` on the server, with the shop ID from the URL path. Hiding a button is not a permission check (the old app's main flaw).
- Every query on a business table filters by `shop_id`.
- When adding or changing a permission, update `shopPermissions.ts` and `docs/roles-and-features.md` in the same change.
- No credentials, tokens, sample accounts or real employee/payment data in code, migrations, logs or fixtures. QA accounts come from the CLI.

**Data integrity**

- Order placement, stock deduction, cancellation/restore and restocks run inside one database transaction each.
- Records with history (users, orders, ingredients, drinks) are disabled/archived/cancelled, never hard-deleted.
- Stock status (available, low, expiring, expired, out) is computed from batches and `minimum_stock`, not stored.
- Every sensitive action writes `audit_logs` with who, what, old and new values.
- Money uses `NUMERIC`, never floating point; currency comes from the shop (default PHP).

**Scope and verification**

- Keep each change to the requested scope; do not scaffold empty features or add code "for later".
- Run `pnpm typecheck`, `pnpm lint`, `pnpm build`, and API tests (`node --test`). Test authorization, calculations, transactions and failure cases against a disposable database.
- Do not claim something is implemented just because it is documented. Update the owning README when behavior changes; add a short ADR under `docs/adr/` only for significant authorization or data-lifecycle decisions.

**Open decisions to settle before building** (the old system and the study do not answer these; `docs/codex-build-prompts.md` records the chosen answers as D1–D7):

1. Can a drink variant without a recipe be sold? (Recommended: no, unless marked "not stock-tracked".)
2. Edit an in-progress order, or force cancel-and-re-ring?
3. Can Employees see all shop orders, or only their own / their shifts?
4. Minimum password length and whether to add forgot-password by email.
5. Who receives which notifications (all staff vs Owner/Manager only)?
6. Where drink images are stored.
7. Data retention periods for orders, audit logs, attendance and closed shops.
