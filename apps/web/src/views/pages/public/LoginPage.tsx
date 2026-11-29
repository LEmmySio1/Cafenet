import ThemeSwitch from '../../components/ThemeSwitch'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import icedLatteArt from '../../../assets/sign-in-iced.webp'
import matchaArt from '../../../assets/sign-in-matcha.webp'
import redVelvetArt from '../../../assets/sign-in-red.webp'
import goldenMilkArt from '../../../assets/sign-in-golden.webp'
import charcoalArt from '../../../assets/sign-in-charcoal.webp'
import { emailPattern, type Account } from '../../../models/auth'
import { ApiError } from '../../../services/api'
import { signIn } from '../../../services/auth'
import Icon from '../../components/Icon'
import PasswordField from '../../components/PasswordField'

type Props = { onSignedIn: (account: Account) => void; notice?: string }

const drinkThemes = [
  { id: 'iced', image: icedLatteArt },
  { id: 'matcha', image: matchaArt },
  { id: 'red', image: redVelvetArt },
  { id: 'golden', image: goldenMilkArt },
  { id: 'charcoal', image: charcoalArt },
]

function messageFor(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) return 'Email or password is incorrect.'
  if (error instanceof ApiError && error.status === 429) return error.message
  if (error instanceof ApiError && error.status === 400) return 'Enter your email and password.'
  return 'Sign-in is unavailable right now. Try again shortly.'
}

export default function LoginPage({ onSignedIn, notice }: Props) {
  const [themeIndex, setThemeIndex] = useState(0)
  const theme = drinkThemes[themeIndex]
  const [slideshowPaused, setSlideshowPaused] = useState(false)

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)')
    let timer: number | undefined
    const syncRotation = () => {
      window.clearInterval(timer)
      if (!motion.matches) {
        setThemeIndex(0)
      } else if (!slideshowPaused) {
        timer = window.setInterval(() => {
          setThemeIndex(index => (index + 1) % drinkThemes.length)
        }, 7000)
      }
    }
    syncRotation()
    motion.addEventListener('change', syncRotation)
    return () => {
      motion.removeEventListener('change', syncRotation)
      window.clearInterval(timer)
    }
  }, [slideshowPaused])

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [capsLock, setCapsLock] = useState(false)
  const [touched, setTouched] = useState({ email: false, password: false })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const emailInput = useRef<HTMLInputElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)
  const signInAttempt = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => signInAttempt.current?.abort(), [])
  const emailError = !email.trim() ? 'Enter your email address.' : !emailPattern.test(email.trim()) ? 'Enter an email address like name@shop.com.' : ''
  const passwordError = password ? '' : 'Enter your password.'
  const showEmailError = touched.email && emailError
  const showPasswordError = touched.password && passwordError
  const checkCaps = (event: KeyboardEvent<HTMLInputElement>) => setCapsLock(event.getModifierState('CapsLock'))

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (signInAttempt.current) return
    setTouched({ email: true, password: true })
    if (emailError || passwordError) {
      (emailError ? emailInput : passwordInput).current?.focus()
      return
    }
    const attempt = new AbortController()
    signInAttempt.current = attempt
    setSubmitting(true)
    setError('')
    try {
      const account = await signIn(email.trim(), password, attempt.signal)
      if (!attempt.signal.aborted) onSignedIn(account)
    } catch (caught) {
      if (attempt.signal.aborted) return
      setError(messageFor(caught))
      setPassword('')
      setTouched(current => ({ ...current, password: false }))
      setSubmitting(false)
      passwordInput.current?.focus()
    } finally {
      signInAttempt.current = null
    }
  }

  return <section className="auth-page" data-theme={theme.id}>
    <div className="auth-visual" aria-hidden="true">
      {drinkThemes.map((drink, index) => (
        <picture key={drink.id} data-scene={drink.id} data-active={drink === theme}>
          {index === 0
            ? <img src={drink.image} alt="" fetchPriority="high" />
            : <>
              <source media="(prefers-reduced-motion: no-preference)" srcSet={drink.image} />
              <img alt="" fetchPriority="low" />
            </>}
        </picture>
      ))}
    </div>
    <header className="auth-header">
      <span className="brand">CafeNet</span>
      <div className="appearance-actions"><a className="button button-secondary" href="#/">Back to home</a><ThemeSwitch /></div>
    </header>
    <div className="auth-stage">
      <div className="auth-panel">
        <form className="auth-card" onSubmit={submit} noValidate aria-labelledby="sign-in-title">
          <h1 id="sign-in-title">Staff sign in</h1>
          <p className="auth-lead">Use the account set up for you by the shop.</p>
          {notice && <p className="form-message" role="status"><Icon name="alert" size={18} />{notice}</p>}
          {error && <p className="form-message" role="alert"><Icon name="alert" size={18} />{error}</p>}

          <div className="field">
            <label htmlFor="sign-in-email">Email</label>
            <input ref={emailInput} id="sign-in-email" name="email" type="email" inputMode="email" autoComplete="username" maxLength={255} placeholder="name@shop.com" value={email}
              aria-invalid={showEmailError ? true : undefined} aria-describedby={showEmailError ? 'sign-in-email-error' : undefined}
              onChange={event => setEmail(event.target.value)} onBlur={() => setTouched(current => ({ ...current, email: true }))} />
            {showEmailError && <p id="sign-in-email-error" className="field-error"><Icon name="alert" size={16} />{emailError}</p>}
          </div>

          <PasswordField ref={passwordInput} id="sign-in-password" name="password" label="Password" autoComplete="current-password" value={password}
            error={showPasswordError || undefined} hint={capsLock ? 'Caps Lock is on.' : undefined}
            onChange={event => setPassword(event.target.value)} onKeyDown={checkCaps} onKeyUp={checkCaps}
            onBlur={() => { setCapsLock(false); setTouched(current => ({ ...current, password: true })) }} />

          <button className="button auth-submit" type="submit" disabled={submitting}>{submitting ? <><span className="spinner" aria-hidden="true" />Signing in…</> : 'Sign in'}</button>
          <p className="field-hint auth-security">For your security, closing or reloading this tab signs you out.</p>

        </form>
      </div>
    </div>
    <footer className="auth-footer">
      <button type="button" className="slideshow-pause" onClick={() => setSlideshowPaused(paused => !paused)}>
        {slideshowPaused ? 'Resume slideshow' : 'Pause slideshow'}
      </button>
    </footer>
  </section>
}
