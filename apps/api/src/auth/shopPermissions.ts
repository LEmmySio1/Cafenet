import type { PoolClient } from 'pg'
import { env } from '../config/env.js'
import { isDatabaseId } from '../database/ids.js'
import { pool } from '../database/database.js'
import { HttpError } from '../http/errors.js'

// Authoritative feature access per shop membership role. docs/roles-and-features.md explains each feature,
// its source in the research study or specification, and whether it is built yet.
export const shopRoles = ['OWNER', 'MANAGER', 'EMPLOYEE'] as const
export type ShopRole = typeof shopRoles[number]

// Cashier and barista duties both belong to EMPLOYEE.
const employee = [
  'pos.use', 'orders.view', 'orders.prepare', 'inventory.view', 'inventory.recordWaste',
  'restockRequests.create', 'notifications.view', 'attendance.own', 'schedule.own',
] as const
const manager = [
  ...employee,
  'orders.cancel', 'orders.discount', 'refunds.approve',
  'inventory.manage', 'inventory.receive', 'inventory.adjust', 'restockRequests.review', 'suppliers.manage',
  'menu.manage', 'finance.view',
  'staff.manageEmployees', 'attendance.manage', 'schedules.manage', 'audit.view',
] as const
const owner = [...manager, 'shop.settings', 'staff.manageManagers', 'ownership.transfer'] as const

// Dormant features are excluded from the permission matrix while their source is retained.
export type ShopPermission = typeof owner[number] | 'storefront.publish' | 'leave.own' | 'leave.review' | 'finance.manage' | 'purchaseOrders.manage'
export const shopPermissions: Record<ShopRole, readonly ShopPermission[]> = { OWNER: owner, MANAGER: manager, EMPLOYEE: employee }

export function isShopRole(value: string): value is ShopRole {
  return shopRoles.some(role => role === value)
}
export function canPerform(role: ShopRole, permission: ShopPermission): boolean {
  return shopPermissions[role].includes(permission)
}

export async function requireRouteShop(userId: string, params: Readonly<Record<string, string>>, permission: ShopPermission): Promise<string> {
  const shopId = params.shopId ?? ''
  await requireShopPermission(userId, shopId, permission)
  return shopId
}

// Use in every shop-scoped handler with the session's user ID and the shop ID from the request path.
// Non-members get 404 so shop IDs cannot be probed; members without the feature or in an inactive shop get 403.
export async function requireShopPermission(userId: string, shopId: string, permission: ShopPermission, client: PoolClient | typeof pool = pool): Promise<ShopRole> {
  if (!isDatabaseId(shopId)) {
    throw new HttpError(404, 'Not found')
  }
  const result = await client.query<{ role: string; shop_status: string }>(
    `SELECT m.role, s.status AS shop_status FROM shop_memberships m JOIN shops s ON s.shop_id = m.shop_id
     JOIN users u ON u.user_id = m.user_id AND u.is_active
     WHERE m.user_id = $1 AND m.shop_id = $2 AND s.slug = $3 AND m.status = 'ACTIVE' AND s.status <> 'CLOSED'`, [userId, shopId, env.shopSlug])
  const access = result.rows[0]
  if (!access || !isShopRole(access.role)) throw new HttpError(404, 'Not found')
  if (access.shop_status !== 'ACTIVE' || !canPerform(access.role, permission)) throw new HttpError(403, 'Access denied')
  return access.role
}
