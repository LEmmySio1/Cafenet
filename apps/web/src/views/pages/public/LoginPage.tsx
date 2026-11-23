import { useState, type FormEvent } from 'react'
import type { Account } from '../../../models/auth'
import { ApiError } from '../../../services/api'
import { signIn } from '../../../services/auth'

type Props = { onSignedIn: (account: Account) => void; notice?: string }

function messageFor(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) return 'Email or password is incorrect.'
  if (error instanceof ApiError && error.status === 429) return error.message
  if (error instanceof ApiError && error.status === 400) return 'Enter your email and password.'
  return 'Sign-in is unavailable right now. Try again shortly.'
}

export default function LoginPage({ onSignedIn, notice }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError('')
    try { onSignedIn(await signIn(email, password)) }
    catch (caught) {
      setError(messageFor(caught))
      setPassword('')
      setSubmitting(false)
    }
  }
  return <section className="auth-page">
    <div className="auth-intro"><p className="eyebrow">Your shop workspace</p><h1>Sign in.</h1><p className="intro">Owners, managers and employees all sign in here. Your account decides which shops and tools you see.</p><p className="auth-note">New coffee shop? <a className="text-link" href="#/register">Learn about registration</a></p></div>
    <form className="auth-form" onSubmit={submit}>
      {notice && <p className="form-message" role="status">{notice}</p>}
      {error && <p className="form-message" role="alert">{error}</p>}
      <label htmlFor="sign-in-email">Email</label>
      <input id="sign-in-email" type="email" autoComplete="username" required maxLength={255} value={email} onChange={event => setEmail(event.target.value)} />
      <div className="label-row"><label htmlFor="sign-in-password">Password</label><button type="button" className="link-button" aria-controls="sign-in-password" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(shown => !shown)}>{showPassword ? 'Hide' : 'Show'}</button></div>
      <input id="sign-in-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} />
      <button className="button" type="submit" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </section>
}
