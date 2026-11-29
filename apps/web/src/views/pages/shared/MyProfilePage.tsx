import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { emailPattern, type Profile } from '../../../models/auth'
import { ApiError } from '../../../services/api'
import { getProfile, updateProfile } from '../../../services/auth'
import Icon from '../../components/Icon'
import PasswordField from '../../components/PasswordField'

const fields = [
  { name: 'firstName', label: 'First name', autoComplete: 'given-name', maxLength: 100 },
  { name: 'middleName', label: 'Middle name (optional)', autoComplete: 'additional-name', maxLength: 100 },
  { name: 'lastName', label: 'Last name', autoComplete: 'family-name', maxLength: 100 },
  { name: 'email', label: 'Email', autoComplete: 'email', maxLength: 255 },
] as const
type FieldErrors = Partial<Record<keyof Profile | 'currentPassword', string>>

export default function MyProfilePage({ onProfileSaved }: { onProfileSaved?: (profile: Profile) => void }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [draft, setDraft] = useState<Profile | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const request = useRef<AbortController | null>(null)

  useEffect(() => {
    const load = new AbortController()
    void getProfile(load.signal).then(data => {
      if (load.signal.aborted) return
      setProfile(data)
      setDraft(data)
    }).catch(() => {
      if (!load.signal.aborted) setMessage('Your profile could not be loaded.')
    })
    return () => load.abort()
  }, [loadAttempt])
  useLayoutEffect(() => () => request.current?.abort(), [])

  const emailChanged = !!profile && !!draft && draft.email.trim().toLowerCase() !== profile.email.toLowerCase()
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!profile || !draft || request.current) return
    setMessage('')
    setStatus('')
    const data = new FormData(event.currentTarget)
    const currentPassword = String(data.get('currentPassword') ?? '')
    const values = {
      firstName: draft.firstName.trim(),
      lastName: draft.lastName.trim(),
      middleName: draft.middleName?.trim() || null,
      email: draft.email.trim().toLowerCase(),
    }
    const invalid: FieldErrors = {}
    if (!values.firstName) invalid.firstName = 'Enter your first name.'
    if (!values.lastName) invalid.lastName = 'Enter your last name.'
    if (values.email.length > 255 || !emailPattern.test(values.email)) invalid.email = 'Enter a valid email address.'
    if (emailChanged && !currentPassword) invalid.currentPassword = 'Enter your current password to change your email.'
    setErrors(invalid)
    const firstInvalid = Object.keys(invalid)[0]
    if (firstInvalid) {
      const input = event.currentTarget.elements.namedItem(firstInvalid)
      if (input instanceof HTMLInputElement) input.focus()
      return
    }

    const updates: Partial<Profile> = {}
    if (values.firstName !== profile.firstName) updates.firstName = values.firstName
    if (values.middleName !== profile.middleName) updates.middleName = values.middleName
    if (values.lastName !== profile.lastName) updates.lastName = values.lastName
    if (emailChanged) updates.email = values.email
    if (Object.keys(updates).length === 0) {
      setStatus('No changes to save.')
      return
    }

    const attempt = new AbortController()
    request.current = attempt
    setSaving(true)
    try {
      const next = await updateProfile(updates, emailChanged ? currentPassword : undefined, attempt.signal)
      if (attempt.signal.aborted) return
      setProfile(next)
      setDraft(next)
      setStatus('Profile saved.')
      onProfileSaved?.(next)
    } catch (error) {
      if (attempt.signal.aborted) return
      if (error instanceof ApiError && error.status === 409) {
        setErrors({ email: 'This email is already in use.' })
      } else if (error instanceof ApiError && error.status === 400 && emailChanged) {
        setErrors({ currentPassword: error.message })
      } else {
        setMessage(error instanceof ApiError ? error.message : 'Your profile could not be saved.')
      }
    } finally {
      request.current = null
      if (!attempt.signal.aborted) setSaving(false)
    }
  }

  return <section className="auth-card" aria-labelledby="profile-title">
    <h1 id="profile-title">My Profile</h1>
    <p><a className="button button-secondary" href="#/app/change-password">Change password</a></p>
    <p className="auth-lead">Update the name and email on your account.</p>
    {message && <p className="form-message" role="alert"><Icon name="alert" size={18} />{message}</p>}
    {status && <p className="form-message" role="status">{status}</p>}
    {!draft && (message
      ? <button className="button button-secondary" type="button" onClick={() => { setMessage(''); setLoadAttempt(current => current + 1) }}>Try again</button>
      : <p role="status">Loading your profile…</p>)}
    {draft && <form onSubmit={submit} noValidate aria-labelledby="profile-title">
      {fields.map(field => {
        const id = `profile-${field.name}`
        const error = errors[field.name]
        return <div className="field" key={field.name}>
          <label htmlFor={id}>{field.label}</label>
          <input id={id} name={field.name} type={field.name === 'email' ? 'email' : 'text'} value={draft[field.name] ?? ''}
            autoComplete={field.autoComplete} maxLength={field.maxLength} required={field.name !== 'middleName'} disabled={saving}
            aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined}
            onChange={event => {
              setDraft({ ...draft, [field.name]: event.target.value })
              setErrors(current => ({ ...current, [field.name]: undefined }))
              setStatus('')
            }} />
          {error && <p className="field-error" id={`${id}-error`} role="alert"><Icon name="alert" size={16} />{error}</p>}
        </div>
      })}
      {emailChanged && <PasswordField id="profile-current-password" name="currentPassword" label="Current password" autoComplete="current-password"
        error={errors.currentPassword} hint="Required when changing your email." required disabled={saving}
        onChange={() => setErrors(current => ({ ...current, currentPassword: undefined }))} />}
      <button className="button auth-submit" type="submit" disabled={saving}>
        {saving ? <><span className="spinner" aria-hidden="true" />Saving…</> : 'Save profile'}
      </button>
    </form>}
  </section>
}
