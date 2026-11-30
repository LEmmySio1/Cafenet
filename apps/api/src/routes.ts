import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Principal, Role } from './auth/roles.js'
import { sendJson } from './http/json.js'
import { isDatabaseReady } from './database/database.js'
import { getProfile, login, logout, me, patchProfile, postPassword } from './app/controllers/auth.js'
import {
  deleteStaffInvitation, getPublicInvitation, getStaffInvitations, getStaffMembers,
  patchStaffMember, postAcceptInvitation, postStaffInvitation,
} from './app/controllers/staff.js'
import {
  deleteIngredient, deleteSupplier, getIngredients, getSuppliers, getUnits, patchIngredient,
  patchSupplier, postIngredient, postSupplier,
} from './app/controllers/inventory.js'
import { transferOwnership } from './app/controllers/ownership.js'
import { deleteDrink, deleteVariant, getDrinks, getMenu, patchDrink, patchVariant, postDrink, postVariant, putRecipe } from './app/controllers/menu.js'
import { getReport } from './app/controllers/reports.js'
import { shopSettings } from './app/controllers/shopSettings.js'
import { getCancellation, getCheckout, getOrderReceipt, getOrders, patchOrderStatus, postRefund, postOrder, postOrderCancellation } from './app/controllers/orders.js'
import { workforce } from './app/controllers/workforce.js'
import {
  getIngredientBatches, getRestockRequests, getRestocks, patchRestockRequest, postRestock, postRestockRequest,
} from './app/controllers/restocks.js'
import { getIngredientLog, postAdjustment, postWaste } from './app/controllers/movements.js'
import { getNotifications, patchExpiryDisposal, patchNotificationRead, postAlertCheck } from './app/controllers/notifications.js'
export type Route = {
  method: string
  path: string
  // 'authenticated' admits any active session; shop permissions are checked against memberships in the handler.
  access: 'public' | 'authenticated' | readonly Role[]
  handle: (request: IncomingMessage, response: ServerResponse, principal: Principal | null, params: Readonly<Record<string, string>>) => void | Promise<void>
}
export const routes: readonly Route[] = [
  { method:'GET',path:'/shops/:shopId/workforce/:kind',access:'authenticated',handle:workforce },
  { method:'POST',path:'/shops/:shopId/workforce/:kind',access:'authenticated',handle:workforce },
  { method:'GET',path:'/shops/:shopId/settings',access:'authenticated',handle:shopSettings },
  { method:'PUT',path:'/shops/:shopId/settings',access:'authenticated',handle:shopSettings },
  { method: 'GET', path: '/shops/:shopId/reports/:kind', access: 'authenticated', handle: getReport },
  { method: 'POST', path: '/shops/:shopId/ownership-transfer', access: 'authenticated', handle: transferOwnership },
  { method: 'GET', path: '/health', access: 'public', handle: (_request, response) => sendJson(response, 200, { status: 'ok' }) },
  { method: 'GET', path: '/ready', access: 'public', handle: async (_request, response) => {
    const ready = await isDatabaseReady()
    sendJson(response, ready ? 200 : 503, { status: ready ? 'ready' : 'unavailable' })
  } },
  { method: 'POST', path: '/auth/login', access: 'public', handle: login },
  { method: 'POST', path: '/auth/logout', access: 'authenticated', handle: logout },
  { method: 'GET', path: '/me', access: 'authenticated', handle: me },
  { method: 'GET', path: '/me/profile', access: 'authenticated', handle: getProfile },
  { method: 'PATCH', path: '/me/profile', access: 'authenticated', handle: patchProfile },
  { method: 'POST', path: '/me/password', access: 'authenticated', handle: postPassword },
  { method: 'GET', path: '/shops/:shopId/members', access: 'authenticated', handle: getStaffMembers },
  { method: 'PATCH', path: '/shops/:shopId/members/:membershipId', access: 'authenticated', handle: patchStaffMember },
  { method: 'GET', path: '/shops/:shopId/invitations', access: 'authenticated', handle: getStaffInvitations },
  { method: 'POST', path: '/shops/:shopId/invitations', access: 'authenticated', handle: postStaffInvitation },
  { method: 'DELETE', path: '/shops/:shopId/invitations/:invitationId', access: 'authenticated', handle: deleteStaffInvitation },
  { method: 'GET', path: '/invitations/:token', access: 'public', handle: getPublicInvitation },
  { method: 'POST', path: '/invitations/:token/accept', access: 'public', handle: postAcceptInvitation },
  { method: 'GET', path: '/units', access: 'authenticated', handle: getUnits },
  { method: 'GET', path: '/shops/:shopId/ingredients', access: 'authenticated', handle: getIngredients },
  { method: 'POST', path: '/shops/:shopId/ingredients', access: 'authenticated', handle: postIngredient },
  { method: 'PATCH', path: '/shops/:shopId/ingredients/:ingredientId', access: 'authenticated', handle: patchIngredient },
  { method: 'DELETE', path: '/shops/:shopId/ingredients/:ingredientId', access: 'authenticated', handle: deleteIngredient },
  { method: 'GET', path: '/shops/:shopId/suppliers', access: 'authenticated', handle: getSuppliers },
  { method: 'POST', path: '/shops/:shopId/suppliers', access: 'authenticated', handle: postSupplier },
  { method: 'PATCH', path: '/shops/:shopId/suppliers/:supplierId', access: 'authenticated', handle: patchSupplier },
  { method: 'DELETE', path: '/shops/:shopId/suppliers/:supplierId', access: 'authenticated', handle: deleteSupplier },
  { method: 'GET', path: '/shops/:shopId/menu', access: 'authenticated', handle: getMenu },
  { method: 'GET', path: '/shops/:shopId/drinks', access: 'authenticated', handle: getDrinks },
  { method: 'POST', path: '/shops/:shopId/drinks', access: 'authenticated', handle: postDrink },
  { method: 'PATCH', path: '/shops/:shopId/drinks/:drinkId', access: 'authenticated', handle: patchDrink },
  { method: 'DELETE', path: '/shops/:shopId/drinks/:drinkId', access: 'authenticated', handle: deleteDrink },
  { method: 'POST', path: '/shops/:shopId/drinks/:drinkId/variants', access: 'authenticated', handle: postVariant },
  { method: 'PATCH', path: '/shops/:shopId/drinks/:drinkId/variants/:variantId', access: 'authenticated', handle: patchVariant },
  { method: 'DELETE', path: '/shops/:shopId/drinks/:drinkId/variants/:variantId', access: 'authenticated', handle: deleteVariant },
  { method: 'PUT', path: '/shops/:shopId/drinks/:drinkId/variants/:variantId/recipe', access: 'authenticated', handle: putRecipe },
  { method: 'POST', path: '/shops/:shopId/orders', access: 'authenticated', handle: postOrder },
  { method: 'GET', path: '/shops/:shopId/orders/checkouts/:checkoutKey', access: 'authenticated', handle: getCheckout },
  { method: 'GET', path: '/shops/:shopId/orders/:orderId/receipt', access: 'authenticated', handle: getOrderReceipt },
  { method: 'GET', path: '/shops/:shopId/orders', access: 'authenticated', handle: getOrders },
  { method: 'PATCH', path: '/shops/:shopId/orders/:orderId/status', access: 'authenticated', handle: patchOrderStatus },
  { method: 'GET', path: '/shops/:shopId/orders/:orderId/cancellation', access: 'authenticated', handle: getCancellation },
  { method:'POST',path:'/shops/:shopId/orders/:orderId/refund',access:'authenticated',handle:postRefund },
  { method: 'POST', path: '/shops/:shopId/orders/:orderId/cancel', access: 'authenticated', handle: postOrderCancellation },
  { method: 'GET', path: '/shops/:shopId/restocks', access: 'authenticated', handle: getRestocks },
  { method: 'POST', path: '/shops/:shopId/restocks', access: 'authenticated', handle: postRestock },
  { method: 'GET', path: '/shops/:shopId/ingredients/:ingredientId/batches', access: 'authenticated', handle: getIngredientBatches },
  { method: 'GET', path: '/shops/:shopId/restock-requests', access: 'authenticated', handle: getRestockRequests },
  { method: 'POST', path: '/shops/:shopId/restock-requests', access: 'authenticated', handle: postRestockRequest },
  { method: 'PATCH', path: '/shops/:shopId/restock-requests/:requestId', access: 'authenticated', handle: patchRestockRequest },
  { method: 'GET', path: '/shops/:shopId/ingredient-log', access: 'authenticated', handle: getIngredientLog },
  { method: 'POST', path: '/shops/:shopId/waste', access: 'authenticated', handle: postWaste },
  { method: 'POST', path: '/shops/:shopId/adjustments', access: 'authenticated', handle: postAdjustment },
  { method: 'GET', path: '/shops/:shopId/notifications', access: 'authenticated', handle: getNotifications },
  { method: 'PATCH', path: '/shops/:shopId/notifications/:notificationId/disposal', access: 'authenticated', handle: patchExpiryDisposal },
  { method: 'PATCH', path: '/shops/:shopId/notifications/:notificationId/read', access: 'authenticated', handle: patchNotificationRead },
  { method: 'POST', path: '/shops/:shopId/notifications/check', access: 'authenticated', handle: postAlertCheck },
]
