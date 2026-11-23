# Roles and features

Who can do what in a shop. The permission codes are enforced from `apps/api/src/auth/shopPermissions.ts`, which is authoritative; update this page in the same change when that file changes. `GET /me` returns each active membership's permissions, and the workspace menu is built from them.

Sources: the research study *FINAL SIA 1 Montero Sio (Twelve Coffee Digos)* (physical page numbers) and the revised specification (`output/pdf/coffee-system-detailed-specification-revised.pdf`). Where they conflict, the specification wins: cashier and barista are both EMPLOYEE, employees cannot change stock directly (R-08), and Finance/HR are functions, not login roles (R-09).

Status: **Menu page** = a placeholder page is reachable from the workspace menu but the feature is not built. **Planned** = no page yet. Nothing below is a completed business feature.

## Shop roles

| Feature | Permission | Owner | Manager | Employee | Source | Status |
|---|---|:-:|:-:|:-:|---|---|
| Take orders at the POS: sizes, notes, discounts, cash/GCash, receipts | `pos.use` | ✓ | ✓ | ✓ | Study pp. 10, 13; spec Orders | Menu page |
| Search order history | `orders.view` | ✓ | ✓ | ✓ | Study pp. 20–21 | Menu page |
| Prepare and mark orders served | `orders.prepare` | ✓ | ✓ | ✓ | Study p. 13 (barista) | Planned |
| Cancel orders with a reason | `orders.cancel` | ✓ | ✓ | | Study p. 10; spec cancellation | Planned |
| Approve refunds | `refunds.approve` | ✓ | ✓ | | Spec roles | Planned |
| Notifications (low stock, expiry, restock) | `notifications.view` | ✓ | ✓ | ✓ | Study p. 47 | Menu page |
| View stock, batches and expiry | `inventory.view` | ✓ | ✓ | ✓ | Study p. 9 | Menu page |
| Record waste, spillage and spoilage | `inventory.recordWaste` | ✓ | ✓ | ✓ | Study p. 39; spec R-08 | Planned |
| Request a restock | `restockRequests.create` | ✓ | ✓ | ✓ | Study p. 15 | Menu page (employees) |
| Review restock requests | `restockRequests.review` | ✓ | ✓ | | Study pp. 15, 22 | Menu page |
| Purchase orders | `purchaseOrders.manage` | ✓ | ✓ | | Study p. 9; spec R-02 | Planned |
| Receive deliveries into dated batches; restock history | `inventory.receive` | ✓ | ✓ | | Study pp. 22–23; spec R-08 | Menu page |
| Ingredients, units and reorder levels; ingredient logs | `inventory.manage` | ✓ | ✓ | | Study p. 9 | Menu page |
| Controlled stock adjustments | `inventory.adjust` | ✓ | ✓ | | Spec R-08 | Menu page |
| Suppliers | `suppliers.manage` | ✓ | ✓ | | Study p. 22 | Menu page |
| Drinks, sizes and recipes | `menu.manage` | ✓ | ✓ | | Study p. 44 | Menu page |
| Sales overview, best sellers, employee sales summary | `finance.view` | ✓ | ✓ | | Study p. 46 | Menu page |
| Expenses, shift reconciliation, saved reports | `finance.manage` | ✓ | ✓ | | Study pp. 11, 17; spec R-04 | Planned |
| Clock in and out; own attendance | `attendance.own` | ✓ | ✓ | ✓ | Study pp. 12, 24 | Menu page (employees) |
| Own schedule | `schedule.own` | ✓ | ✓ | ✓ | Study p. 12 | Menu page (employees) |
| Own leave and overtime requests | `leave.own` | ✓ | ✓ | ✓ | Study p. 12; spec R-05 | Planned |
| Review leave and overtime | `leave.review` | ✓ | ✓ | | Study p. 16 | Planned |
| Staff attendance and corrections | `attendance.manage` | ✓ | ✓ | | Study p. 25 | Menu page |
| Staff schedules | `schedules.manage` | ✓ | ✓ | | Study p. 16 | Menu page |
| Employee accounts and invitations | `staff.manageEmployees` | ✓ | ✓ | | Spec staff invitations | Menu page |
| Audit log | `audit.view` | ✓ | ✓ | | Study p. 48 | Menu page |
| Shop settings | `shop.settings` | ✓ | | | Spec roles | Planned |
| Storefront customization and publishing | `storefront.publish` | ✓ | | | Spec (manager rights open; owner-only by default) | Planned |
| Appoint and remove managers | `staff.manageManagers` | ✓ | | | Spec roles | Planned |
| Transfer ownership | `ownership.transfer` | ✓ | | | Spec ownership | Planned |

Managers and owners see management pages instead of the employee versions of restock requests, attendance and schedule. Everyone has My Profile, Change Password and Sign out.

## Outside shop roles

- **Platform administrator** (`platform_administrators`, not a shop role): review shop applications, request changes, suspend or reactivate shops, audited support access. Overview menu page exists; the rest is planned. Platform access never grants a shop role.
- **Visitor or customer** (no membership): public pages, and later published shop pages and pickup ordering. Shop records, recipes, costs, stock and staff data are never public.

## Research items not adopted as written

- Cashiers updating stock directly (study pp. 6, 18–19): replaced by waste recording and restock requests (spec R-08).
- Finance and HR as separate logins (study pp. 3, 28–32): handled by owner and manager permissions (spec R-09).
- Validation history (study p. 47): meaning still open, so no permission yet.
- Budget and cash-flow forecasting (study p. 11): deferred until enough data exists (spec R-04).
