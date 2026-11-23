import { useState } from 'react'

const storageKey = 'coffee-management.storage-notice'

function wasDismissed() {
  try { return localStorage.getItem(storageKey) === 'dismissed' } catch { return false }
}

export default function StorageNotice() {
  const [open, setOpen] = useState(() => !wasDismissed())
  if (!open) return null
  const dismiss = () => {
    try { localStorage.setItem(storageKey, 'dismissed') } catch { /* Storage blocked: hide for this visit only. */ }
    setOpen(false)
  }
  return <section className="storage-notice" aria-label="Cookies and browser storage">
    <p>No cookies or tracking here. One browser setting remembers that you closed this notice. <a className="text-link" href="#/privacy">Privacy Policy</a></p>
    <button type="button" className="button" onClick={dismiss}>Got it</button>
  </section>
}
