import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'

export default function ModalDialog({ title, onClose, closable = true, children }: {
  title: string
  onClose: () => void
  closable?: boolean
  children: ReactNode
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current
    const opener = document.activeElement
    element?.showModal()
    return () => {
      element?.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
      else document.querySelector<HTMLElement>('main[tabindex="-1"]')?.focus({ preventScroll: true })
    }
  }, [])

  return <dialog className="record-dialog" ref={dialog} aria-labelledby={titleId} onCancel={event => {
    event.preventDefault()
    if (closable) onClose()
  }}>
    <h2 id={titleId}>{title}</h2>
    {children}
  </dialog>
}
