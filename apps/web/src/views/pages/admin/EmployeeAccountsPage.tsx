import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { emailPattern, shopRoleLabels, type Membership } from '../../../models/auth'
import type { PendingInvitation, StaffMember, StaffRole } from '../../../models/staff'
import { ApiError } from '../../../services/api'
import { createInvitation, listInvitations, listMembers, revokeInvitation, updateMember } from '../../../services/staff'

type Props = { membership?: Membership; currentUserId?: string }

export default function EmployeeAccountsPage({ membership, currentUserId }: Props) {
  const shopId = membership?.shopId
  const canManageManagers = membership?.permissions.includes('staff.manageManagers') ?? false
  const [members, setMembers] = useState<StaffMember[]>([])
  const [invitations, setInvitations] = useState<PendingInvitation[]>([])
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [link, setLink] = useState<{ invitationId: string; href: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const activeRequest = useRef<AbortController | null>(null)
  const linkInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!shopId) return
    const request = new AbortController()
    void Promise.all([listMembers(shopId, request.signal), listInvitations(shopId, request.signal)]).then(([members, invitations]) => {
      if (request.signal.aborted) return
      setMembers(members)
      setInvitations(invitations)
      setLoadState('ready')
    }).catch(caught => {
      if (request.signal.aborted) return
      setError(caught instanceof ApiError ? caught.message : 'Staff accounts could not be loaded.')
      setLoadState('error')
    })
    return () => request.abort()
  }, [shopId, loadAttempt])
  useLayoutEffect(() => () => activeRequest.current?.abort(), [])

  const run = async <T,>(key: string, operation: (signal: AbortSignal) => Promise<T>, update: (value: T) => void) => {
    if (activeRequest.current) return
    const request = new AbortController()
    activeRequest.current = request
    setBusy(key)
    setError('')
    setStatus('')
    try {
      const result = await operation(request.signal)
      if (!request.signal.aborted) update(result)
    } catch (caught) {
      if (!request.signal.aborted) setError(caught instanceof ApiError ? caught.message : 'The change could not be saved.')
    } finally {
      activeRequest.current = null
      if (!request.signal.aborted) setBusy(null)
    }
  }

  if (!shopId) return <p>Select a shop to manage staff accounts.</p>

  const invite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const email = String(data.get('email') ?? '').trim().toLowerCase()
    const role: StaffRole = canManageManagers && data.get('role') === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE'
    if (email.length > 255 || !emailPattern.test(email)) {
      setError('Enter a valid email address.')
      return
    }
    void run('invite', signal => createInvitation(shopId, email, role, signal), result => {
      setInvitations(items => [...items, { invitationId: result.invitationId, email, role, expiresAt: result.expiresAt }])
      setLink({ invitationId: result.invitationId, href: new URL(result.invitePath, window.location.origin).href })
      setCopied(false)
      form.reset()
    })
  }

  const copyLink = async () => {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link.href)
      setCopied(true)
    } catch {
      linkInput.current?.focus()
      linkInput.current?.select()
      setStatus('Copy the selected link to share it.')
    }
  }

  const changeMember = (member: StaffMember, changes: { role?: StaffRole; status?: StaffMember['status'] }) => {
    void run(`member-${member.membershipId}`, signal => updateMember(shopId, member.membershipId, changes, signal), updated => {
      setMembers(items => items.map(item => item.membershipId === updated.membershipId ? updated : item))
      setStatus('Staff account updated.')
    })
  }

  return <section className="staff-page" aria-labelledby="staff-title">
    <h1 id="staff-title">Employee Accounts</h1>
    <p>Invite staff and manage who can access this shop.</p>
    {error && <p className="form-message" role="alert">{error}</p>}
    {status && <p className="form-message" role="status">{status}</p>}
    {loadState === 'loading' && <p role="status">Loading staff accounts…</p>}
    {loadState === 'error' && <button className="button button-secondary" type="button" onClick={() => {
      setError('')
      setLoadState('loading')
      setLoadAttempt(attempt => attempt + 1)
    }}>Try again</button>}
    {loadState === 'ready' && <>
      <section aria-labelledby="invite-staff-title">
        <h2 id="invite-staff-title">Invite staff</h2>
        <form className="auth-card" onSubmit={invite} aria-labelledby="invite-staff-title">
          <div className="field">
            <label htmlFor="staff-invitation-email">Email</label>
            <input id="staff-invitation-email" name="email" type="email" required maxLength={255} disabled={busy !== null} />
          </div>
          {canManageManagers && <div className="field">
            <label htmlFor="staff-invitation-role">Role</label>
            <select id="staff-invitation-role" name="role" disabled={busy !== null}>
              <option value="EMPLOYEE">Employee</option>
              <option value="MANAGER">Manager</option>
            </select>
          </div>}
          <button type="submit" className="button" disabled={busy !== null}>{busy === 'invite' ? 'Creating…' : 'Create invitation'}</button>
        </form>
        {link && <div className="notice">
          <p role="status">Invitation created. Copy and share this link with the invitee. It expires in 7 days and cannot be shown again after you close it.</p>
          <div className="field">
            <label htmlFor="staff-invite-link">Invitation link</label>
            <input id="staff-invite-link" ref={linkInput} value={link.href} readOnly />
          </div>
          <div className="page-actions">
            <button type="button" className="button button-secondary" onClick={() => void copyLink()}>Copy link</button>
            <button type="button" className="link-button" onClick={() => { setLink(null); setCopied(false) }}>Done</button>
            {copied && <span role="status">Link copied.</span>}
          </div>
        </div>}
      </section>

      <section aria-labelledby="pending-staff-title">
        <h2 id="pending-staff-title">Pending invitations</h2>
        {invitations.length === 0 ? <p>No pending invitations.</p> : <ul className="staff-list">
          {invitations.map(invitation => <li key={invitation.invitationId}>
            <div><strong>{invitation.email}</strong><p>{shopRoleLabels[invitation.role]} · Expires <time dateTime={invitation.expiresAt}>{new Date(invitation.expiresAt).toLocaleString()}</time></p></div>
            {(invitation.role === 'EMPLOYEE' || canManageManagers) && <button type="button" className="link-button"
              aria-label={`Revoke invitation for ${invitation.email}`} disabled={busy !== null} onClick={() => {
                if (!window.confirm(`Revoke the invitation for ${invitation.email}?`)) return
                void run(`invite-${invitation.invitationId}`, signal => revokeInvitation(shopId, invitation.invitationId, signal), () => {
                  setInvitations(items => items.filter(item => item.invitationId !== invitation.invitationId))
                  setLink(current => current?.invitationId === invitation.invitationId ? null : current)
                  setStatus('Invitation revoked.')
                })
              }}>{busy === `invite-${invitation.invitationId}` ? 'Revoking…' : 'Revoke'}</button>}
          </li>)}
        </ul>}
      </section>

      <section aria-labelledby="staff-members-title">
        <h2 id="staff-members-title">Members</h2>
        {members.length === 0 ? <p>No staff accounts found.</p> : <ul className="staff-list">
          {members.map(member => {
            const name = `${member.firstName} ${member.lastName}`
            const canEdit = member.userId !== currentUserId && member.role !== 'OWNER' && (canManageManagers || member.role === 'EMPLOYEE')
            const nextStatus = member.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'
            return <li key={member.membershipId}>
              <div><strong>{name}</strong><p>{member.email}</p><p>{shopRoleLabels[member.role]} · {member.status === 'ACTIVE' ? 'Active' : 'Disabled'}</p></div>
              {canEdit && <div className="staff-controls">
                {canManageManagers && <select aria-label={`Role for ${name}`} value={member.role} disabled={busy !== null}
                  onChange={event => {
                    const role = event.target.value === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE'
                    if (window.confirm(`Change ${name}’s role to ${shopRoleLabels[role]}?`)) changeMember(member, { role })
                  }}>
                  <option value="EMPLOYEE">Employee</option>
                  <option value="MANAGER">Manager</option>
                </select>}
                <button type="button" className="link-button"
                  aria-label={`${nextStatus === 'DISABLED' ? 'Disable' : 'Re-enable'} ${name}`} disabled={busy !== null}
                  onClick={() => {
                    if (nextStatus === 'ACTIVE' || window.confirm(`Disable access for ${name}?`)) changeMember(member, { status: nextStatus })
                  }}>{busy === `member-${member.membershipId}` ? 'Saving…' : nextStatus === 'DISABLED' ? 'Disable' : 'Re-enable'}</button>
              </div>}
            </li>
          })}
        </ul>}
      </section>
    </>}
  </section>
}
