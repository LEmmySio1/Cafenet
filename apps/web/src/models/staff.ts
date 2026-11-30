import type { ShopRole } from './auth'

export type StaffRole = Exclude<ShopRole, 'OWNER'>
export type MemberStatus = 'ACTIVE' | 'DISABLED'
export type StaffMember = {
  membershipId: string
  userId: string
  firstName: string
  lastName: string
  email: string
  role: ShopRole
  status: MemberStatus
}
export type PendingInvitation = {
  invitationId: string
  email: string
  role: StaffRole
  expiresAt: string
}
export type CreatedInvitation = Pick<PendingInvitation, 'invitationId' | 'expiresAt'> & { invitePath: string }
export type InvitationDetails = { shopName: string; role: StaffRole; hasAccount: boolean }
export type NewStaffAccount = { firstName: string; lastName: string; password: string }
