import { useState, type FormEvent } from 'react'
import type { Membership } from '../../../models/auth'
import { apiRequest } from '../../../services/api'
import { listMembers } from '../../../services/staff'
import useShopList from '../../components/useShopList'

export default function OwnershipPage({ membership }: { membership?: Membership }) {
  const shopId = membership?.shopId
  const members = useShopList(shopId, listMembers)
  const managers = members.records?.filter(member => member.role === 'MANAGER' && member.status === 'ACTIVE')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function transfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !shopId) return
    setBusy(true)
    setError('')
    try {
      await apiRequest('/shops/' + encodeURIComponent(shopId) + '/ownership-transfer', {
        method: 'POST',
        body: Object.fromEntries(new FormData(event.currentTarget)),
      })
      window.location.hash = '#/sign-in'
      window.location.reload()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Transfer failed.')
      setBusy(false)
    }
  }

  return <section>
    <h1>Transfer ownership</h1>
    <p>The selected manager becomes Owner and your role becomes Manager. Sign in again after the transfer.</p>
    {(error || members.error) && <p role="alert">{error || members.error}</p>}
    {managers?.length ? <form className="workspace-edit" onSubmit={transfer}>
      <label className="field">New owner<select name="membershipId" required defaultValue="">
        <option value="" disabled>Choose a manager</option>
        {managers.map(manager => <option key={manager.membershipId} value={manager.membershipId}>{manager.firstName} {manager.lastName} ({manager.email})</option>)}
      </select></label>
      <label className="field">Current password<input type="password" name="currentPassword" autoComplete="current-password" required /></label>
      <button className="button" disabled={busy}>Confirm ownership transfer</button>
    </form> : managers && <p>No active managers are available.</p>}
  </section>
}