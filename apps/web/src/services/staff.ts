import type { CreatedInvitation, InvitationDetails, MemberStatus, NewStaffAccount, PendingInvitation, StaffMember, StaffRole } from '../models/staff'
import { apiRequest } from './api'

const membersPath = (shopId: string) => `/shops/${encodeURIComponent(shopId)}/members`
const invitationsPath = (shopId: string) => `/shops/${encodeURIComponent(shopId)}/invitations`
const invitationPath = (token: string) => `/invitations/${encodeURIComponent(token)}`

export function listMembers(shopId: string, signal: AbortSignal) {
  return apiRequest<StaffMember[]>(membersPath(shopId), { signal })
}

export function listInvitations(shopId: string, signal: AbortSignal) {
  return apiRequest<PendingInvitation[]>(invitationsPath(shopId), { signal })
}

export function createInvitation(shopId: string, email: string, role: StaffRole, signal: AbortSignal) {
  return apiRequest<CreatedInvitation>(invitationsPath(shopId), { method: 'POST', body: { email, role }, signal })
}

export function revokeInvitation(shopId: string, invitationId: string, signal: AbortSignal) {
  return apiRequest<void>(`${invitationsPath(shopId)}/${encodeURIComponent(invitationId)}`, { method: 'DELETE', signal })
}

export function updateMember(shopId: string, membershipId: string, body: { role?: StaffRole; status?: MemberStatus }, signal: AbortSignal) {
  return apiRequest<StaffMember>(`${membersPath(shopId)}/${encodeURIComponent(membershipId)}`, { method: 'PATCH', body, signal })
}

export function inspectInvitation(token: string, signal: AbortSignal) {
  return apiRequest<InvitationDetails>(invitationPath(token), { bearer: null, signal })
}

export function acceptInvitation(token: string, account: NewStaffAccount | { currentPassword: string } | undefined, signal: AbortSignal) {
  return apiRequest<void>(`${invitationPath(token)}/accept`, { method: 'POST', body: account ?? {}, bearer: account ? null : undefined, signal })
}
