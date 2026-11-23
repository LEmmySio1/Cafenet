import { useEffect, useRef, useState, type ReactNode } from 'react'

type NavItem = { slug: string; label: string; group: string }
type Props = {
  workspaceName: string
  workspaceDetail: string
  userName: string
  items: readonly NavItem[]
  accountItems: readonly NavItem[]
  current: string
  onSwitch?: () => void
  onSignOut: () => void
  children: ReactNode
}

export default function WorkspaceLayout({ workspaceName, workspaceDetail, userName, items, accountItems, current, onSwitch, onSignOut, children }: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const main = useRef<HTMLElement>(null)
  useEffect(() => { window.scrollTo(0, 0); main.current?.focus({ preventScroll: true }) }, [current])
  const groups = [...new Set(items.map(item => item.group))]
  const link = (item: NavItem) => <a key={item.slug} href={`#/app/${item.slug}`} aria-current={current === item.slug ? 'page' : undefined}>{item.label}</a>
  return <div className="workspace">
    <a className="skip-link" href="#workspace-main" onClick={event => { event.preventDefault(); main.current?.focus() }}>Skip to content</a>
    <aside className="sidebar">
      <div className="sidebar-head">
        <span className="brand"><span className="brand-mark" aria-hidden="true">C</span>Coffee Management</span>
        <button type="button" className="menu-toggle" aria-expanded={menuOpen} aria-controls="workspace-menu" onClick={() => setMenuOpen(open => !open)}>{menuOpen ? 'Close' : 'Menu'}</button>
      </div>
      <div id="workspace-menu" className={menuOpen ? 'sidebar-body open' : 'sidebar-body'} onClick={event => { if (event.target instanceof HTMLAnchorElement) setMenuOpen(false) }}>
        <div className="workspace-identity">
          <p className="workspace-name">{workspaceName}</p>
          <p className="workspace-detail">{workspaceDetail}</p>
          {onSwitch && <button type="button" className="link-button" onClick={onSwitch}>Switch workspace</button>}
        </div>
        <nav aria-label="Workspace">{groups.map(group => <div key={group} className="nav-group"><p className="nav-group-label">{group}</p>{items.filter(item => item.group === group).map(link)}</div>)}</nav>
        <div className="sidebar-account">
          <p className="account-name">{userName}</p>
          <nav aria-label="Account">{accountItems.map(link)}</nav>
          <button type="button" className="link-button" onClick={onSignOut}>Sign out</button>
        </div>
      </div>
    </aside>
    <main id="workspace-main" ref={main} tabIndex={-1} className="workspace-main">{children}</main>
  </div>
}
