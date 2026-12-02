# Browser QA results: Owner, Manager, Employee

Date: 2026-12-03. Run by the team lead with headless Chrome, driven over the DevTools protocol by a throwaway script kept outside the repository. No dependency was added.

- **Environment.** A disposable Docker PostgreSQL 18 database (in-memory, deleted when stopped) with migrations 001–024 plus this branch's refund-cap migration (then numbered 025, now 028; develop's 025–027 were not yet merged). Shop `CafeNet1` (slug `browser-qa`). App at http://localhost:5173 (Vite dev server), API on port 3999. `apps/api/.env` and `coffee_inventory_qa` were not used.
- **Accounts.** All synthetic: Owner Taylor Santos, Manager Morgan Reyes, Employee Jamie Cruz (`*@cafenet.test`). The Manager and Employee passwords are unique and random. Passwords and invitation links are not in this report, the logs or the screenshots.
- **Sessions.** Each role used its own browser context: separate cookies, storage and session, like separate profiles.
- **Expectations.** Taken from `docs/roles-and-features.md` and `shopPermissions.ts` (the source of truth).
- **Writes.** Only synthetic records in the disposable database:
  - 2 ingredients and 1 delivery
  - 1 drink, its size and recipe
  - 2 orders, 1 cancellation and 1 refund
  - 1 waste entry and 1 restock request
  - 2 shifts and 2 clock-ins
  - 2 invitations
- **Evidence.** Screenshots are in `docs/reviews/browser-qa-evidence/`.
- **Scope.** These are browser results only. API and integration results are in `qa-report.md` and are not repeated here.

No browser console errors appeared during the pass. The only HTTP response of 400 or above was the expected 409 for the duplicate invitation (A3).

## Owner

| # | Check | Result | Notes |
|---|---|---|---|
| O1 | Sign in | Pass | Lands on `#/app` with the full menu: Dashboard, POS, Orders, Notifications, Ingredients & Stock, Restock Requests, Receive Stock, Drinks & Recipes, Sales Overview, Employee Accounts, Staff Attendance, Staff Schedules, Shop Settings, Audit Logs. |
| O2 | Shop settings | Pass | The form loads: name, contact, time zone, currency, expiry warning, order delay. Not saved. |
| O3 | Staff management | Pass | The invite form offers Employee and Manager roles. Pending invitations and members are listed. |
| O4 | Reports | Pass | Sales Overview and Best Sellers load. |
| O5 | Audit log | Pass | Records invitations, deliveries, orders, restock requests and shifts, with person, table and before/after values. No token-like strings. |
| O6 | Invite a Manager and an Employee | Pass | Both invitations were created. Each link was opened in a separate browser context and accepted with first name, last name and password, giving "Invitation accepted. You joined CafeNet1." Both invitees then signed in. |
| O7 | Transfer ownership page reachable | Pass | Page opened only; no transfer was made. |

## Manager

| # | Check | Result | Notes |
|---|---|---|---|
| M1 | Sign in and menu | Pass | The menu matches the matrix: no Shop Settings, no Transfer Ownership. |
| M2 | Inventory | Pass | Created two ingredients through the UI. |
| M3 | Restock receiving | Pass | Received one delivery with two batches. A double-click on "Record restock" created one restock with two items, confirmed in the database. |
| M4 | Reports | Pass | Sales Overview, Best Sellers and Audit Logs load. |
| M5 | Employee management | Pass | The invite form has no role choice, so the Manager can invite only Employees. "Disable" appears only on the Employee row. |
| M6 | Cannot change the Owner | Pass | The Owner row has no controls. Opening `#/app/shop-settings` or `#/app/transfer-ownership` directly shows "Page not available". |
| M7 | Cannot manage another Manager | Pass (partial) | Only one Manager exists. The Manager row (self) has no controls, and Manager can't be chosen as an invite role. The API side of this rule is covered by the integration tests. |
| M8 | Drinks and recipes | Pass | Created a drink, a size and a recipe (18 g beans, 200 ml milk). See note N2. |
| M9 | Schedules and attendance | Pass | Assigned shifts to the Employee and to self, and clocked in. |
| M10 | Notifications: "Check stock now" | Pass | Raised Low stock (beans) and Stock expiring (milk). |

## Employee

| # | Check | Result | Notes |
|---|---|---|---|
| E1 | Sign in and menu | Pass | Dashboard, POS, Orders, Notifications, Ingredients & Stock, My Restock Requests, Record waste, My Attendance, My Schedule, My Profile. The dashboard shows no sales figures. |
| E2 | Place a sample order | Pass | 6 × QA Latte at 120.00, discount 20.00, cash 1000.00. A double-click on "Place order" created one order and one payment. |
| E3 | Receipt | Pass | Subtotal PHP 720.00, discount 20.00, total 700.00, tendered 1000.00, change 300.00. The cashier is Jamie Cruz, and the price columns are labelled PHP. Both database consistency views are empty. |
| E4 | Stock deduction | Pass | Beans 600 → 492 g (6 × 18), now shown as "Low stock". Milk 3000 → 1800 ml (6 × 200). |
| E5 | Record waste | Pass | 150 ml milk spillage: 1800 → 1650 ml. A double-click recorded it once. |
| E6 | Restock request | Pass | Request #1 for 1500 g beans. A double-click created one request. |
| E7 | Restricted pages: menu and direct links | Pass | These 13 pages are absent from the menu, and each shows "Page not available" when opened by direct link: sales, best-sellers, staff, shop-settings, audit-logs, attendance, schedules, restock-history, restock-requests, adjustments, drinks, suppliers, transfer-ownership. Profile and Change Password stay available. |
| E8 | Own attendance only | Pass | After clocking in, only Jamie's row is shown. The Manager's clock-in (Morgan) is not visible. |
| E9 | Own schedule only | Pass | Only "QA shift Jamie" is shown. The Manager's shift is not visible. |
| E10 | Notifications | Pass | Low stock and Stock expiring alerts are delivered to the Employee. They appear on Refresh or at the next 60-second poll. |
| E11 | No inventory editing | Pass | The stock page shows only "Batches", with no Add, Edit or Archive. |

## All roles

| # | Check | Result | Notes |
|---|---|---|---|
| A1 | Sign out | Pass (×3) | Returns to `#/sign-in` with "You have signed out." |
| A2 | Protected page after logout | Pass (×3) | Owner `shop-settings`, Manager `staff` and Employee `pos` were tried three ways: by hash link, by pressing Back twice, and by a fresh page load. Each time the sign-in form is shown. |
| A3 | Server-side session revocation | Pass | Manager and Employee have 0 live sessions after sign-out. The Owner's 2 remaining sessions are a curl sign-in made during setup and the user's own earlier browser sign-in; neither belongs to this pass. A duplicate invitation for the same email got the expected 409 "already a pending invitation". |

## Frontend fix verification (FE-01 to FE-06)

| ID | Result | Evidence |
|---|---|---|
| FE-01 randomUUID fallback | Pass (simulated) | `crypto.randomUUID` was removed in the page, as on a plain-HTTP LAN tablet. The Manager then placed order 0002 (Bank transfer, reference QA-BT-0001) successfully. A real LAN-IP device was not used. |
| FE-02 refund double-submit | Pass | Cancelled order 0001, which then showed "Refund due PHP 700.00". A double-click on "Confirm money returned" recorded exactly one refund of 700.00. The pending button state was too brief to observe. The cancellation returned stock exactly: beans 474 → 582 g, milk 1450 → 2650 ml. |
| FE-03 report currency | Pass | Sales Overview column headers carry "(PHP)". |
| FE-04 one-date filter | Pass | "From" only gives "Choose both a start and an end date, or leave both empty." No request is sent and the data stays on screen. |
| FE-05 payment label | Pass | Shown as "Bank transfer", not `BANK_TRANSFER`. |
| FE-06 receipt currency and null payment | Pass (partial) | The Price and Total headers show (PHP). A null payment method can't be produced from the UI; not run. |

BE-01 (500 log format) was not part of this pass; it remains pending.

## Failures

None.

## Observations (not failures; for triage)

- **N1.** "Received date and time" in Receive delivery is required but starts empty. The form silently refuses to submit until it is filled; the browser's own validation bubble is the only cue. A default of "now" would speed up receiving.
- **N2.** A new drink size is saved as Inactive, and the Add size form has no Active checkbox. It has to be activated through Edit size before it appears on the POS.
- **N3.** The Sales Overview "Refunds (PHP)" cell shows `0` while the other cells show `0.00`.
- **N4.** The PHP 700.00 refund on cancelled order 0001 does not appear in Sales Overview, because the report covers served orders only. Whether refunds on cancelled orders should be reported is a product decision; it relates to DB-05.
- **N5.** The Audit Logs time column shows raw UTC ISO timestamps (e.g. `2026-12-02T16:53:47Z`) rather than shop-local time.
- **N6.** Managers can assign shifts to the Owner; Taylor Santos is listed in Staff Schedules. This is allowed by `schedules.manage` and is not a membership change. Noted for policy only.
- **N7.** DB-04 at runtime: the delivery form's double-click guard prevented a duplicate from the UI. The server-side gap from DB-04 (no idempotency on API retries) is unchanged.
- **N8.** `account:create` stored a password that didn't match the input when its prompts were answered through piped (non-interactive) input. Interactive use was not affected. This only matters for scripted setup.

## Not run

- Real plain-HTTP LAN tablet (FE-01 was simulated instead).
- Partial refunds: the UI offers no partial-refund input.
- EXPIRED write-off: it needs a batch past its expiry date and the 15-minute job.
- Disabling a signed-in Employee and checking they lose access.
- Revoking an invitation and reopening its link, and reopening an accepted invitation.
- Ownership transfer.
- Saving shop settings.
- Visual regression, accessibility (axe) and mobile viewports: no baseline or tooling in this pass.
