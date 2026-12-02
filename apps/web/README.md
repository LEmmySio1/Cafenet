# Web ownership

CafeNet opens to a landing page with a staff sign-in link. After sign-in, staff enter the shop workspace and its menu shows the permissions returned by the API. A staff invitation is the public exception: open the shared link to join, then sign in to the workspace.

The views folder owns screens and reusable controls. Controllers coordinate workspace navigation. Services call relative `/api` paths through the development or production proxy. Client models describe API responses.

See the [role matrix](../../docs/roles-and-features.md) for the retained workflows and [web rules](AGENTS.md) for contribution guidance.

The dashboard links to daily operations and shows open orders and stock alerts. Sales Overview contains reporting. From Ingredients & Stock, staff can open ingredient history and authorized staff can open stock adjustments. Receive Stock links to Suppliers. My Profile links to Change Password.


Use the Dark mode switch in the upper-right area of the workspace and public pages. CafeNet follows the device theme until you choose a mode. The browser remembers your choice locally.

## Stock and sales controls

Owners and Managers can apply a POS discount with a required reason. For an expired batch, use **Confirm disposal** in Notifications after the batch has been physically disposed of. **Mark as read** only changes the current user’s inbox. Use **Next** to review older notifications or deliveries.

## Interrupted checkout or stock entry

The current browser tab retains only the pending operation ID, scoped to the signed-in staff member and shop. After refreshing or navigating away, sign in again if prompted. For a pending checkout, select **Recover receipt** in Point of Sale to open the saved receipt even if the drink is now sold out. If no checkout is found, check Orders before taking another payment. For an unconfirmed delivery, refresh the history in **Receive Stock**. For an unconfirmed batch adjustment or waste entry, check **Ingredient Logs**. Retry with the original details to reuse the pending ID. Clear the pending ID only after verifying the result or having a manager resolve it. Closing the tab or blocking browser storage can remove this recovery aid.

## Employee handoff

- **Lost account access.** Contact an Owner or Manager through the shop's usual channel. Keep the same account so past orders, attendance and stock activity remain linked to the correct person. The workspace has no self-service reset.
- **Offline sales or waste.** If the shop approves continuing offline, keep one paper entry per event with a unique shift reference, event time, and transaction details. Keep payment-card credentials off the record. After service returns, check Orders or Ingredient Logs with a manager before entering anything. Keep the original timestamp on the paper record because the POS records the time it receives the checkout.
- **Closing the shift.** Hand the manager the drawer count, electronic payment totals, outstanding refunds, and any unresolved paper entries or unconfirmed submissions. Use Sales Overview and payment-provider records for the manager's reconciliation.
- **Stock and expiry.** Record counts in the ingredient's base unit and identify the batch. Report count discrepancies to a manager for a batch adjustment. An automatic expiry write-off updates stock. Report physical disposal separately through the shop's procedure to avoid deducting that batch twice.
