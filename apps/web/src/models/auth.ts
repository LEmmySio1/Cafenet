export type ShopRole = 'OWNER' | 'MANAGER' | 'EMPLOYEE'
export type SessionGrant = { token: string; expiresAt: string }
// permissions come from the API's shop permission matrix; the browser never derives them from the role.
export type Membership = { shopId: string; shopName: string; shopStatus: 'ACTIVE'; role: ShopRole; permissions: string[] }
export type Account = {
  user: { id: string; firstName: string; lastName: string; email: string }
  memberships: Membership[]
}
export type Profile = Pick<Account['user'], 'firstName' | 'lastName' | 'email'> & { middleName: string | null }
export const minimumPasswordLength = 12
export const maximumPasswordBytes = 1024
export const emailPattern = /^[^\s@\0]+@[^\s@\0]+\.[^\s@\0]+$/
export const shopRoleLabels: Record<ShopRole, string> = { OWNER: 'Owner', MANAGER: 'Manager', EMPLOYEE: 'Employee' }
