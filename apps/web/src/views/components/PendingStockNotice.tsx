import type { ReactNode } from 'react'

type Props = {
  entry: 'delivery' | 'batch adjustment' | 'waste entry'
  onClear: () => void
  children: ReactNode
}

export default function PendingStockNotice({ entry, onClear, children }: Props) {
  return <div className="notice">
    <p role="status">An earlier {entry} is unconfirmed. Retry with the same details, or check the history before recording it again.</p>
    <div className="record-actions">
      {children}
      <button type="button" className="button button-secondary" onClick={onClear}>Clear after review</button>
    </div>
  </div>
}
