# API ownership

See [root setup](../../README.md) and [API rules](AGENTS.md).

| Location | Responsibility |
|---|---|
| src/index.ts | Startup and shutdown |
| src/app.ts | Dispatch, access checks and error responses |
| src/routes.ts | HTTP route registry with named path parameters |
| src/app/controllers | Validation and HTTP responses |
| src/app/services | Business rules and transactions |
| src/app/models | Parameterized queries; accept the transaction client when needed |
| src/auth | Passwords, sessions, login limiting and shop permissions |
| src/config | Environment validation |
| src/http | Shared transport helpers |
| src/database | Pool, migrations and schema history |

Feature folders are placeholders until needed. Shared transport/auth code already has an owner; do not duplicate it in app/middleware. Implemented endpoints: `GET /health`, `GET /ready`, `POST /auth/login`, `POST /auth/logout` and `GET /me` (account and active shop memberships with their permissions). `GET /me/profile` reads the signed-in account and `PATCH /me/profile` updates it. Changing email requires the current password. `POST /me/password` changes the password and revokes other sessions. These account changes write platform-level audit entries. `src/database/create-account.ts` is the operator command for first accounts; see the root README.

## Staff and invitations

- `GET /shops/:shopId/members` lists staff and their membership status. Owners can manage Managers and Employees. Managers can manage Employees.
- `PATCH /shops/:shopId/members/:membershipId` changes a Manager or Employee role or toggles the membership between `ACTIVE` and `DISABLED`. The actor's membership and the Owner membership are protected.
- `GET /shops/:shopId/invitations` lists pending invitations the actor can manage without including tokens. `POST` on that route creates an invitation and returns its link once. `DELETE /shops/:shopId/invitations/:invitationId` revokes a pending invitation.
- `GET /invitations/:token` previews a live invitation. `POST /invitations/:token/accept` accepts it with the invited account's password or current bearer session, or with a name and password for a new account.

Share the returned fragment link with its intended recipient. Invitations expire after seven days and are stored as SHA-256 hashes. The backend does not send email. Do not record the URL path for token-bearing requests at proxies, gateways, or other access log systems. Invitation responses use `Cache-Control: no-store`. Staff mutations and the related audits commit together. A disabled membership loses access to that shop while the global account is retained.

## Inventory catalogue and suppliers

`GET /units` returns shared units to authenticated accounts. Shop ingredient and supplier resources support listing, creation, editing, and archiving. All quantities and costs are decimal strings. The inventory query uses the shop's date and counts only positive, unexpired batch stock. Status priority is expired stock with quantity remaining, out of stock, low stock, expiring within the shop warning window, then available. Only inventory managers receive the weighted unit cost of usable stock and archived ingredients.

Ingredient archive is blocked by active drink recipes. Changing an ingredient's unit is blocked once a restock, request, or recipe references it. An archive marks the row inactive and keeps its history. Catalogue changes write shop audit entries in the same transaction.

## Menu and recipes

Shop menu managers write drinks, variants and recipes through `/shops/:shopId/drinks`. Sizes start inactive, and an active size must have at least one ingredient in its recipe. Stock quantities use the ingredient's base unit. Drinks and sizes are archived instead of being deleted. Menu and price changes commit with their audit entries.

`GET /shops/:shopId/menu` reports prices and current availability for the POS. The query uses each shop's timezone and includes only active drinks and sizes. Its availability result checks stock for one cup. Order placement must recheck the quantities and state in its transaction.

## POS placement and receipts

`POST /shops/:shopId/orders` requires a UUID v4 `checkoutKey` and saves the order, its captured payment, status history and stock movements in one transaction. It reads prices and recipes from the database, checks non-expired stock, and consumes the earliest-expiring available batches first. Order numbers restart on each shop's business day. Money and stock amounts use decimal strings. Receipts are at `GET /shops/:shopId/orders/:orderId/receipt`. Employees may view receipts from the current business day and for orders they created. Owners and Managers can view all shop receipts. Only those roles can apply a positive discount. Send `discountReason` with the checkout. The reason is recorded in the order audit entry. `GET /shops/:shopId/orders/checkouts/:checkoutKey` resolves a saved checkout for the signed-in cashier only. It returns the order ID and number without writing an order, recording a payment, or changing stock.

Migration 005 adds cash received and change to payments and permits a zero-total charge for a free or fully discounted order. Existing payments keep their previous data. Cash receipts for those rows may have no recorded tendered/change.

## Receiving and restock requests

`/shops/:shopId/restocks` records a delivery and lists its received batches. GET returns 25 deliveries per page using `?page=1` by default. The POST requires a UUID v4 `operationId`. Reuse it with the same details if the result is uncertain. A replay returns the saved delivery without adding stock again. Each line creates a batch with its own expiry and a stock movement in the same transaction. The expiry date may be the shop's current day or later. `GET /shops/:shopId/ingredients/:ingredientId/batches` lists stock history for one ingredient and exposes costs to inventory managers.

`/shops/:shopId/restock-requests` creates restock requests and lists the signed-in user's requests or the full queue for reviewers. A review approves or rejects a pending request without changing inventory. Receiving and requesting stock create notifications for their permitted recipients and write shop audit entries.

## Order board and cancellation

The shop order list supports status, business date, search, and pagination. Employees can view the current business day and their own past orders. Owners and Managers can view all orders. Status can move from placed to preparing, then served. The shop's order delay setting is returned with the list.

Owners and Managers can cancel before serving. Placed orders return safe unused stock to the original batches. For preparing orders, only explicit safe returns are restored. The transaction records the disposition in status history, writes compensating stock movements, and leaves outstanding captured payment available for separate refund confirmation. Confirm the refund after returning cash or completing the external refund. Migration 008 stores the structured disposition.

## Stock movements

`POST /shops/:shopId/waste` deducts usable stock in expiry order and records spillage or spoilage. Supply a UUID v4 `operationId` and reuse it for an unconfirmed retry. Identical retries return 204, and changed details with a previously committed ID return 409. Migration 025 stores operation identities alongside the existing stock transaction. `POST /shops/:shopId/adjustments` applies a signed correction to a specific batch with a reason and requires a UUID v4 `operationId`. A replay returns 204 without changing stock again. Both routes return 409 if a committed ID is reused with changed details. Stock balances, ledger entries and audit records commit together.

`GET /shops/:shopId/ingredient-log` lists movements with ingredient, type and date filters. Employees can view the current shop day plus six preceding shop days. Inventory managers can view the full history.

## Stock alerts

The API checks the configured active shop at startup and every 15 minutes or on demand with `POST /shops/:shopId/notifications/check` for inventory managers with adjustment permission. It uses each shop's timezone and expiry warning window. Expired stock is written off once. New expiry alerts remain open until an Owner or Manager confirms physical disposal with `PATCH /shops/:shopId/notifications/:notificationId/disposal`. Confirmation records an audit entry and does not deduct stock again. Previously resolved alerts retain their historical status.

The inbox at `GET /shops/:shopId/notifications` returns 25 alerts per page delivered to the signed-in membership. Use `?page=2` for older alerts or `?unread=true` to filter the full inbox. It also returns separate counts of open critical and warning alerts. Recipients mark individual alerts read with `PATCH /shops/:shopId/notifications/:notificationId/read`. Migration 009 prevents duplicate open stock alerts for the same condition.

## Sales reporting

Sales Overview reports net sales for paid, served orders after their recorded refunds. The cancelled-order refund total is separate and uses the refund timestamp in the shop time zone.

## Single-shop release

Set `SHOP_SLUG` in `apps/api/.env` to the installed shop's unique database slug. A matching active membership is required for all sign-ins and authenticated requests. `GET /me` returns the signed-in account and a single configured shop membership. Shop paths retain their numeric IDs, and requests for any other shop return 404. Staff invitations and scheduled stock checks also use the configured shop.

For a new database, configure the intended slug before running `account:create`. The first run creates the configured shop and its first Owner. Later runs can grant Manager or Employee access only to that shop. Owners and Managers can also invite staff through the application. An invited person with an existing account can confirm its password when accepting the invitation before normal sign-in.

Platform applications, platform review endpoints, and public storefront routes are excluded from this release. Existing schema and records are retained.

## Optional drink images

Migration 024 adds nullable `drinks.image_path`. Drink create/edit requests accept `imagePath`; omission preserves the current value on edit and `null` clears it. Menu and management responses expose the path. Only same-origin `/drink-images/` filenames with lowercase letters, digits, underscores/hyphens and jpg/jpeg/png/webp/avif extensions are accepted. External URLs, traversal and SVG are rejected by input validation and the database constraint. Menu permissions and shop scoping are unchanged. Files are served by the web host; this does not add an upload endpoint or store image bytes in PostgreSQL.
