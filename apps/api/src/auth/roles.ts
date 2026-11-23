export const roles = ['SUPER_ADMIN', 'ADMIN', 'EMPLOYEE'] as const
export type Role = typeof roles[number]
export type Principal = { userId: string; role: Role }
export function isRole(value: string): value is Role {
  return roles.some(role => role === value)
}
// Account administration cannot alter ROOT. ROOT profile changes need a separate self-service flow.
export function canManageUser(actor: Principal, target: Principal, nextRole: Role = target.role): boolean {
  if (target.role === 'SUPER_ADMIN') return false
  return actor.role === 'SUPER_ADMIN' ||
    (actor.role === 'ADMIN' && target.role === 'EMPLOYEE' && nextRole === 'EMPLOYEE')
}
export function canAccessOwnRecord(actor: Principal, ownerId: string): boolean {
  return actor.role !== 'EMPLOYEE' || actor.userId === ownerId
}
