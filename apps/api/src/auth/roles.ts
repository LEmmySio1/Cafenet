export const roles = ['SUPER_ADMIN', 'ADMIN', 'EMPLOYEE'] as const
export type Role = typeof roles[number]
export type Principal = { userId: string; role: Role }
export function isRole(value: string): value is Role {
  return roles.some(role => role === value)
}
