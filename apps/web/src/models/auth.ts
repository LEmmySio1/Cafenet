export type ShopRole = 'OWNER' | 'MANAGER' | 'EMPLOYEE'
export type ShopStatus = 'DRAFT' | 'PENDING_REVIEW' | 'CHANGES_REQUESTED' | 'ACTIVE' | 'SUSPENDED'
export type SessionGrant = { token: string; expiresAt: string }
// permissions come from the API's shop permission matrix; the browser never derives them from the role.
export type Membership = { shopId: string; shopName: string; shopSlug: string; shopStatus: ShopStatus; role: ShopRole; permissions: string[] }
export type Account = {
  user: { id: string; firstName: string; lastName: string; email: string }
  isPlatformAdmin: boolean
  memberships: Membership[]
}
export const shopRoleLabels: Record<ShopRole, string> = { OWNER: 'Owner', MANAGER: 'Manager', EMPLOYEE: 'Employee' }
export const shopStatusLabels: Record<ShopStatus, string> = {
  DRAFT: 'Not submitted', PENDING_REVIEW: 'Pending review', CHANGES_REQUESTED: 'Changes requested', ACTIVE: 'Active', SUSPENDED: 'Suspended',
}
