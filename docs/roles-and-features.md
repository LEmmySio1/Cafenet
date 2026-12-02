> Current deployment serves one configured shop. Owner, Manager and Employee are the active roles. Platform administration, storefront, purchase orders, finance records and leave are deferred. See [Single-shop decision](adr/0004-single-shop-scope.md).

# Roles and features

Who can do what in a shop. The permission codes are enforced from `apps/api/src/auth/shopPermissions.ts`, which is authoritative; update this page in the same change when that file changes. `GET /me` returns each active membership's permissions, and the workspace menu is built from them.

Sources: the research study *FINAL SIA 1 Montero Sio (Twelve Coffee Digos)* (physical page numbers) and the revised specification (`output/pdf/coffee-system-detailed-specification-revised.pdf`). Where they conflict, the specification wins: cashier and barista are both EMPLOYEE, employees cannot change stock directly (R-08), and Finance/HR are functions, not login roles (R-09).

Status: **Menu page** = a placeholder page is reachable from the workspace menu but the feature is not built. **Planned** = no page yet. **Implemented** means the workspace and API support the workflow.

## Shop roles

| Feature | Permission | Owner | Manager | Employee | Source | Status |
|---|---|:-:|:-:|:-:|---|---|
| Take orders at the POS: sizes, notes, cash/GCash, receipts; POS menu and the dashboard overview | `pos.use` | ✓ | ✓ | ✓ | Study pp. 10, 13; spec Orders | Implemented |
| Apply a POS discount with a recorded reason | `orders.discount` | ✓ | ✓ | | Shop discount policy | Implemented |
| Search order history and open receipts (employees see their own orders and today's orders; owners and managers see all) | `orders.view` | ✓ | ✓ | ✓ | Study pp. 20–21 | Implemented |
| Prepare and mark orders served | `orders.prepare` | ✓ | ✓ | ✓ | Study p. 13 (barista) | Implemented |
| Cancel orders with a reason | `orders.cancel` | ✓ | ✓ | | Study p. 10; spec cancellation | Implemented |
| Approve refunds | `refunds.approve` | ✓ | ✓ | | Spec roles | Implemented |
| Notifications (low stock, expiry, restock) | `notifications.view` | ✓ | ✓ | ✓ | Study p. 47 | Implemented |
| Confirm physical disposal of expired batches | `inventory.adjust` | ✓ | ✓ | | Shop stock workflow | Implemented |
| View stock, batches, expiry and the ingredient log (unit costs hidden without `inventory.manage`) | `inventory.view` | ✓ | ✓ | ✓ | Study p. 9 | Implemented |
| Record waste, spillage and spoilage | `inventory.recordWaste` | ✓ | ✓ | ✓ | Study p. 39; spec R-08 | Implemented |
| Request a restock | `restockRequests.create` | ✓ | ✓ | ✓ | Study p. 15 | Implemented |
| Review restock requests | `restockRequests.review` | ✓ | ✓ | | Study pp. 15, 22 | Implemented |
| Receive deliveries into dated batches; restock history | `inventory.receive` | ✓ | ✓ | | Study pp. 22–23; spec R-08 | Implemented |
| Create and edit ingredients, units and reorder levels; see unit costs | `inventory.manage` | ✓ | ✓ | | Study p. 9 | Implemented |
| Controlled stock adjustments; run the stock alert check | `inventory.adjust` | ✓ | ✓ | | Spec R-08 | Implemented |
| Suppliers | `suppliers.manage` | ✓ | ✓ | | Study p. 22 | Implemented |
| Drinks, sizes and recipes | `menu.manage` | ✓ | ✓ | | Study p. 44 | Implemented |
| Sales overview, best sellers, cashier sales summary, dashboard trend | `finance.view` | ✓ | ✓ | | Study p. 46 | Implemented |
| Clock in and out; own attendance | `attendance.own` | ✓ | ✓ | ✓ | Study pp. 12, 24 | Implemented |
| Own schedule | `schedule.own` | ✓ | ✓ | ✓ | Study p. 12 | Implemented |
| Staff attendance and corrections | `attendance.manage` | ✓ | ✓ | | Study p. 25 | Implemented |
| Staff schedules | `schedules.manage` | ✓ | ✓ | | Study p. 16 | Implemented |
| Employee accounts and invitations | `staff.manageEmployees` | ✓ | ✓ | | Spec staff invitations | Implemented |
| Audit log | `audit.view` | ✓ | ✓ | | Study p. 48 | Implemented |
| Shop settings | `shop.settings` | ✓ | | | Spec roles | Implemented |
| Appoint and disable managers | `staff.manageManagers` | ✓ | | | Spec roles | Implemented |
| Transfer ownership | `ownership.transfer` | ✓ | | | Spec ownership | Implemented |

Managers and owners see management pages instead of the employee versions of restock requests, attendance and schedule. All signed-in roles can update their own profile, change their password and sign out. Changing email or password requires the current password. Changing the password keeps the current session and revokes the others.

## API route to permission map

Every shop-scoped handler calls `requireShopPermission` (directly or through `requireRouteShop`) with the permission below; write services re-check it inside their transaction. Non-members and other shops get 404, members without the permission get 403, no or expired session gets 401. Reviewed in [security review](reviews/security.md).

| Routes (under `/shops/:shopId`) | Permission |
|---|---|
| `GET /menu`, `POST /orders`, `GET /orders/checkouts/:checkoutKey`, `GET /reports/dashboard` | `pos.use`; a discount on `POST /orders` also needs `orders.discount` (checked in the service) |
| `GET /orders`, `GET /orders/:id/receipt` | `orders.view` |
| `PATCH /orders/:id/status` | `orders.prepare` |
| `GET /orders/:id/cancellation`, `POST /orders/:id/cancel` | `orders.cancel` |
| `POST /orders/:id/refund` | `refunds.approve` |
| `GET /ingredients`, `GET /ingredients/:id/batches`, `GET /ingredient-log` | `inventory.view` |
| `POST/PATCH/DELETE /ingredients` | `inventory.manage` |
| `GET/POST /restocks` | `inventory.receive` |
| `POST /waste` | `inventory.recordWaste` |
| `POST /adjustments`, `POST /notifications/check` | `inventory.adjust` |
| `GET/POST /restock-requests` | `restockRequests.create` |
| `PATCH /restock-requests/:id` | `restockRequests.review` |
| `GET/POST/PATCH/DELETE /suppliers` | `suppliers.manage` |
| `/drinks`, variants and recipe writes | `menu.manage` |
| `GET /notifications`, `PATCH /notifications/:id/read` | `notifications.view` |
| `PATCH /notifications/:id/disposal` | `inventory.adjust` |
| `GET /reports/sales`, `GET /reports/best-sellers` | `finance.view` |
| `GET /reports/audit` | `audit.view` |
| `/members`, `/invitations` | `staff.manageEmployees`; inviting, listing or changing managers also needs `staff.manageManagers` |
| `/settings` | `shop.settings` |
| `POST /ownership-transfer` | `ownership.transfer` |
| `/workforce/attendance`, `correct-attendance` | `attendance.manage` |
| `/workforce/my-attendance`, `clock-in`, `clock-out` | `attendance.own` |
| `/workforce/schedules`, `assign-shift` | `schedules.manage` |
| `/workforce/my-schedule` | `schedule.own` |

Outside the shop scope: `/health`, `/ready`, `/auth/login`, `/invitations/:token` (preview and accept) are public; `/auth/logout`, `/me`, `/me/profile`, `/me/password` and `/units` need only a session and act on the caller's own account or on shared reference data.

## Manual staff checks

Use a QA shop and accounts whose owners have agreed to participate. See [First accounts](../README.md#first-accounts) to create the initial shop owner. Use separate browser profiles for the inviter and invitee.

| Signed in as | Action | Expected result |
|---|---|---|
| Owner | Invite a manager and copy the link. Open the link as the invitee. | A new user chooses a password. An existing user signs in with the invited account. After acceptance the membership appears under the intended shop. |
| Manager | Invite an employee, then disable that membership while the employee is signed in. | The employee loses access to protected shop requests. A manager can manage employees only. |
| Employee | Open the staff-management page directly. | Staff records and management actions are unavailable. Personal account settings remain accessible. |
| Owner or manager | Revoke a pending invitation, then open its link. Try reopening an already accepted invitation. | Neither link grants another membership. Self-disable and owner role changes are unavailable in staff management. |



## Research items not adopted as written

- Cashiers updating stock directly (study pp. 6, 18–19): replaced by waste recording and restock requests (spec R-08).
- Finance and HR as separate logins (study pp. 3, 28–32): handled by owner and manager permissions (spec R-09).
- Validation history (study p. 47): meaning still open, so no permission yet.
- Budget and cash-flow forecasting (study p. 11): deferred until enough data exists (spec R-04).
