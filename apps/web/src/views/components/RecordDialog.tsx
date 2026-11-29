import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError } from '../../services/api'
import ModalDialog from './ModalDialog'

type Props = {
  title: string
  submitLabel: string
  children: ReactNode
  onSubmit: (fields: FormData, signal: AbortSignal) => Promise<void>
  onClose: () => void
  disabled?: boolean
}

export default function RecordDialog({ title, submitLabel, children, onSubmit, onClose, disabled }: Props) {
  const request = useRef<AbortController | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useLayoutEffect(() => () => request.current?.abort(), [])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (request.current || disabled) return
    const fields = new FormData(event.currentTarget)
    const attempt = new AbortController()
    request.current = attempt
    setSaving(true)
    setError('')
    try {
      await onSubmit(fields, attempt.signal)
      if (!attempt.signal.aborted) onClose()
    } catch (caught) {
      if (!attempt.signal.aborted) setError(caught instanceof ApiError ? caught.message : caught instanceof Error ? caught.message : 'The change could not be saved.')
    } finally {
      if (request.current === attempt) request.current = null
      if (!attempt.signal.aborted) setSaving(false)
    }
  }

  return <ModalDialog title={title} onClose={onClose} closable={!saving}>
    {error && <p className="form-message" role="alert">{error}</p>}
    <form onSubmit={submit}>
      <fieldset disabled={saving}>{children}</fieldset>
      <div className="record-actions">
        <button className="button button-secondary" type="button" disabled={saving} onClick={onClose}>Cancel</button>
        <button className="button" type="submit" disabled={saving || disabled}>{saving ? <><span className="spinner" aria-hidden="true" />Saving…</> : submitLabel}</button>
      </div>
    </form>
  </ModalDialog>
}
