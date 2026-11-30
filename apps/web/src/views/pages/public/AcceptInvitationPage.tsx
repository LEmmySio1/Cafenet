import ThemeSwitch from '../../components/ThemeSwitch'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { maximumPasswordBytes, minimumPasswordLength, shopRoleLabels, type Account } from '../../../models/auth'
import type { InvitationDetails, NewStaffAccount } from '../../../models/staff'
import { ApiError } from '../../../services/api'
import { acceptInvitation, inspectInvitation } from '../../../services/staff'
import PasswordField from '../../components/PasswordField'

type Props = {
  token: string
  account: Account | null
  onSignOut: () => void
  refreshAccount: (signal: AbortSignal) => Promise<void>
}

export default function AcceptInvitationPage({ token, account, onSignOut, refreshAccount }: Props) {
  const [details, setDetails] = useState<InvitationDetails | null>(null)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const request = useRef<AbortController | null>(null)

  useEffect(() => {
    const load = new AbortController()
    void inspectInvitation(token, load.signal).then(result => {
      if (!load.signal.aborted) setDetails(result)
    }).catch(caught => {
      if (!load.signal.aborted) setLoadError(caught instanceof ApiError && caught.status === 404
        ? 'This invitation is invalid, expired, or no longer available. Ask your shop for a new link.'
        : 'This invitation could not be loaded. Reload the page to try again.')
    })
    return () => load.abort()
  }, [token])
  useLayoutEffect(() => () => request.current?.abort(), [])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!details || request.current || (!details.hasAccount && account)) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const password = String(fields.get('password') ?? '')
    setError('')
    setPasswordError('')
    let credentials: NewStaffAccount | { currentPassword: string } | undefined
    if (!details.hasAccount) {
      const firstName = String(fields.get('firstName') ?? '').trim()
      const lastName = String(fields.get('lastName') ?? '').trim()
      if (!firstName || !lastName) {
        setError('Enter your first and last names.')
        const input = form.elements.namedItem(firstName ? 'lastName' : 'firstName')
        if (input instanceof HTMLInputElement) input.focus()
        return
      }
      if (password.length < minimumPasswordLength || new TextEncoder().encode(password).length > maximumPasswordBytes) {
        setPasswordError(password.length < minimumPasswordLength ? `Enter at least ${minimumPasswordLength} characters.` : 'Choose a shorter password.')
        form.querySelector<HTMLInputElement>('#invite-password')?.focus()
        return
      }
      credentials = { firstName, lastName, password }
    } else if (!account) {
      if (!password || new TextEncoder().encode(password).length > maximumPasswordBytes) {
        setPasswordError('Enter your current password.')
        form.querySelector<HTMLInputElement>('#invite-password')?.focus()
        return
      }
      credentials = { currentPassword: password }
    }

    const attempt = new AbortController()
    request.current = attempt
    setSubmitting(true)
    try {
      await acceptInvitation(token, credentials, attempt.signal)
      if (attempt.signal.aborted) return
      if (account) {
        try { await refreshAccount(attempt.signal) }
        catch { if (!attempt.signal.aborted) setRefreshFailed(true) }
      }
      if (!attempt.signal.aborted) {
        form.reset()
        setAccepted(true)
        window.history.replaceState(null, '', '#/accept-invitation')
      }
    } catch (caught) {
      if (!attempt.signal.aborted) setError(caught instanceof ApiError && caught.status === 403 && account
        ? 'Sign out and confirm the password for the account that received this invitation.'
        : caught instanceof ApiError ? caught.message : 'The invitation could not be accepted.')
    } finally {
      request.current = null
      if (!attempt.signal.aborted) setSubmitting(false)
    }
  }

  return <section className="text-page" aria-labelledby="invitation-title">
    <div className="theme-toolbar"><ThemeSwitch /></div>
    <h1 id="invitation-title">Accept invitation</h1>
    {loadError && <p className="form-message" role="alert">{loadError}</p>}
    {!details && !loadError && <p role="status">Checking invitation…</p>}
    {accepted && <>
      <p className="form-message" role="status">Invitation accepted. You joined {details?.shopName}.</p>
      {account && refreshFailed
        ? <><p>Sign out and sign in again to reload your access.</p><button type="button" className="button" onClick={onSignOut}>Sign out</button></>
        : <a className="button" href={account ? '#/app' : '#/sign-in'}>{account ? 'Open workspace' : 'Sign in'}</a>}
    </>}
    {details && !accepted && <>
      <p className="intro">Join {details.shopName} as {shopRoleLabels[details.role]}.</p>
      {error && <p className="form-message" role="alert">{error}</p>}
      {!details.hasAccount && account
        ? <><p>Sign out to create your invited account.</p><button className="button" type="button" onClick={onSignOut}>Sign out</button></>
        : <form className="auth-card" onSubmit={submit} aria-labelledby="invitation-title">
          {!details.hasAccount && <>
            <div className="field"><label htmlFor="invite-first-name">First name</label><input id="invite-first-name" name="firstName" autoComplete="given-name" maxLength={100} required disabled={submitting} /></div>
            <div className="field"><label htmlFor="invite-last-name">Last name</label><input id="invite-last-name" name="lastName" autoComplete="family-name" maxLength={100} required disabled={submitting} /></div>
          </>}
          {account ? <p>Signed in as {account.user.email}.</p> : <PasswordField id="invite-password" name="password"
            label={details.hasAccount ? 'Current password' : 'Password'} autoComplete={details.hasAccount ? 'current-password' : 'new-password'} required disabled={submitting}
            error={passwordError} hint={details.hasAccount ? 'Use the password for the account that received this invitation.' : `At least ${minimumPasswordLength} characters.`}
            onChange={() => setPasswordError('')} />}
          <div className="page-actions">
            <button className="button" type="submit" disabled={submitting}>{submitting ? <><span className="spinner" aria-hidden="true" />Accepting…</> : 'Accept invitation'}</button>
            {account && <button className="link-button" type="button" disabled={submitting} onClick={onSignOut}>Use a different account</button>}
          </div>
        </form>}
    </>}
    {(!details || !accepted) && <p><a href={account ? '#/app' : '#/sign-in'} className="button button-secondary">{account ? 'Back to workspace' : 'Back to sign in'}</a></p>}
  </section>
}
