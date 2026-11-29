import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { maximumPasswordBytes, minimumPasswordLength } from '../../../models/auth'
import { ApiError } from '../../../services/api'
import { changePassword } from '../../../services/auth'
import Icon from '../../components/Icon'
import PasswordField from '../../components/PasswordField'

type FieldErrors = Partial<Record<'currentPassword' | 'newPassword', string>>

export default function ChangePasswordPage() {
  const [errors, setErrors] = useState<FieldErrors>({})
  const [message, setMessage] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const request = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => request.current?.abort(), [])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (request.current) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const currentPassword = String(fields.get('currentPassword') ?? '')
    const newPassword = String(fields.get('newPassword') ?? '')
    setSaved(false)
    setMessage('')
    const invalid: FieldErrors = {}
    const encoder = new TextEncoder()
    if (!currentPassword) invalid.currentPassword = 'Enter your current password.'
    else if (encoder.encode(currentPassword).length > maximumPasswordBytes) invalid.currentPassword = 'Your current password is too long.'
    if (newPassword.length < minimumPasswordLength) invalid.newPassword = `Enter at least ${minimumPasswordLength} characters.`
    else if (encoder.encode(newPassword).length > maximumPasswordBytes) invalid.newPassword = 'Choose a shorter password.'
    setErrors(invalid)
    const firstInvalid = Object.keys(invalid)[0]
    if (firstInvalid) {
      const input = form.elements.namedItem(firstInvalid)
      if (input instanceof HTMLInputElement) input.focus()
      return
    }

    const attempt = new AbortController()
    request.current = attempt
    setSaving(true)
    try {
      await changePassword(currentPassword, newPassword, attempt.signal)
      if (!attempt.signal.aborted) {
        form.reset()
        setSaved(true)
      }
    } catch (error) {
      if (attempt.signal.aborted) return
      if (error instanceof ApiError && error.status === 400) setErrors({ currentPassword: error.message })
      else setMessage(error instanceof ApiError ? error.message : 'Your password could not be changed.')
    } finally {
      request.current = null
      if (!attempt.signal.aborted) setSaving(false)
    }
  }

  return <section className="auth-card" aria-labelledby="change-password-title">
    <h1 id="change-password-title">Change Password</h1>
    <p className="auth-lead">Changing your password signs you out of your other sessions.</p>
    {message && <p className="form-message" role="alert"><Icon name="alert" size={18} />{message}</p>}
    {saved && <p className="form-message" role="status"><Icon name="check" size={18} />Password changed. You’re still signed in here.</p>}
    <form onSubmit={submit} noValidate aria-labelledby="change-password-title">
      <PasswordField id="change-current-password" name="currentPassword" label="Current password" autoComplete="current-password"
        error={errors.currentPassword} required disabled={saving} onChange={() => { setErrors(current => ({ ...current, currentPassword: undefined })); setSaved(false) }} />
      <PasswordField id="change-new-password" name="newPassword" label="New password" autoComplete="new-password"
        hint={`At least ${minimumPasswordLength} characters.`} error={errors.newPassword} minLength={minimumPasswordLength} required disabled={saving}
        onChange={() => { setErrors(current => ({ ...current, newPassword: undefined })); setSaved(false) }} />
      <button className="button auth-submit" type="submit" disabled={saving}>
        {saving ? <><span className="spinner" aria-hidden="true" />Saving…</> : 'Change password'}
      </button>
    </form>
  </section>
}
