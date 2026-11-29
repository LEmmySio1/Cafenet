import { useState, type ComponentPropsWithRef } from 'react'
import Icon from './Icon'

type Props = Omit<ComponentPropsWithRef<'input'>, 'type'> & {
  id: string
  label: string
  error?: string
  hint?: string
}

export default function PasswordField({ id, label, error, hint, ...input }: Props) {
  const [visible, setVisible] = useState(false)
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const description = [error ? errorId : '', hint ? hintId : ''].filter(Boolean).join(' ')
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <div className="input-with-action">
      <input {...input} id={id} type={visible ? 'text' : 'password'} aria-invalid={error ? true : undefined} aria-describedby={description || undefined} />
      <button type="button" className="input-action" aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} aria-controls={id} disabled={input.disabled}
        onClick={() => setVisible(shown => !shown)}><Icon name={visible ? 'eyeOff' : 'eye'} /></button>
    </div>
    {hint && <p id={hintId} className="field-hint">{hint}</p>}
    {error && <p id={errorId} className="field-error" role="alert"><Icon name="alert" size={16} />{error}</p>}
  </div>
}
