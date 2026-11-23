import { pool } from '../database/database.js'
import { HttpError } from '../http/errors.js'

// Authoritative feature access per shop membership role. docs/roles-and-features.md explains each feature,
// its source in the research study or specification, and whether it is built yet.
export const shopRoles = ['OWNER', 'MANAGER', 'EMPLOYEE'] as const
export type ShopRole = typeof shopRoles[number]

// Cashier and barista duties both belong to EMPLOYEE.
const employee = [
  'pos.use', 'orders.view', 'orders.prepare', 'inventory.view', 'inventory.recordWaste',
  'restockRequests.create', 'notifications.view', 'attendance.own', 'schedule.own', 'leave.own',
] as const
const manager = [
  ...employee,
  'orders.cancel', 'refunds.approve',
  'inventory.manage', 'inventory.receive', 'inventory.adjust', 'restockRequests.review', 'purchaseOrders.manage', 'suppliers.manage',
  'menu.manage', 'finance.view', 'finance.manage',
  'staff.manageEmployees', 'attendance.manage', 'schedules.manage', 'leave.review', 'audit.view',
] as const
const owner = [...manager, 'shop.settings', 'storefront.publish', 'staff.manageManagers', 'ownership.transfer'] as const

export type ShopPermission = typeof owner[number]
export const shopPermissions: Record<ShopRole, readonly ShopPermission[]> = { OWNER: owner, MANAGER: manager, EMPLOYEE: employee }

export function isShopRole(value: string): value is ShopRole {
  return shopRoles.some(role => role === value)
}
export function canPerform(role: ShopRole, permission: ShopPermission): boolean {
  return shopPermissions[role].includes(permission)
}

// Use in every shop-scoped handler with the session's user ID and the shop ID from the request path.
// Non-members get 404 so shop IDs cannot be probed; members without the feature or in an inactive shop get 403.
export async function requireShopPermission(userId: string, shopId: string, permission: ShopPermission): Promise<ShopRole> {
  if (!/^[1-9]\d{0,18}$/.test(shopId)) throw new HttpError(404, 'Not found')
  const result = await pool.query<{ role: string; shop_status: string }>(
    `SELECT m.role, s.status AS shop_status FROM shop_memberships m JOIN shops s ON s.shop_id = m.shop_id
     WHERE m.user_id = $1 AND m.shop_id = $2 AND m.status = 'ACTIVE' AND s.status <> 'CLOSED'`, [userId, shopId])
  const access = result.rows[0]
  if (!access || !isShopRole(access.role)) throw new HttpError(404, 'Not found')
  if (access.shop_status !== 'ACTIVE' || !canPerform(access.role, permission)) throw new HttpError(403, 'Access denied')
  return access.role
}
