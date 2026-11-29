# Shared authenticated pages

Screens used by multiple roles belong here, such as inventory, ingredient logs, stock alerts and own profile. Shared placement never implies identical permissions: show allowed actions and enforce authorization through the API. See the [page organization](../README.md).

## Page files

**My Profile** and **Change Password** are available to signed-in staff. Ingredients & Stock shows live stock summaries, expiry and a searchable ingredient list. Owners and managers can also add, edit or archive ingredients. Point of Sale uses the shop menu, takes payments with order placement, and prints the saved receipt. Orders shows live in-progress orders and the searchable order log, with ordered status actions, permissions-based cancellation and stored receipts. Adjustments & Waste records batch corrections for managers and waste for managers and employees. Ingredient Logs shows filtered stock movement history within each role’s visibility. Notifications shows unread and resolved alerts and supports a manual stock check for managers.

- [AdjustmentsWastePage.tsx](AdjustmentsWastePage.tsx): Adjustments & Waste
- [ChangePasswordPage.tsx](ChangePasswordPage.tsx): Change your password and end other sessions
- [IngredientLogsPage.tsx](IngredientLogsPage.tsx): Ingredient Logs
- [InventoryPage.tsx](InventoryPage.tsx): Ingredients & Stock
- [MyProfilePage.tsx](MyProfilePage.tsx): Edit your name and email. An email change asks for your current password.
- [NotificationsPage.tsx](NotificationsPage.tsx): Notifications
- [OrdersPage.tsx](OrdersPage.tsx): Orders
- [POSPage.tsx](POSPage.tsx): Point of Sale

POS drink cards display optional same-origin image paths returned by the menu API. Missing images leave the normal text/price controls usable. Artwork is served from the web host; no demo menu records are embedded in the page.
