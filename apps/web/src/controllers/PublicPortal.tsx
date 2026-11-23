import { useEffect, useRef, useState, type ComponentType } from 'react'
import HomePage from '../views/pages/public/HomePage'
import AboutPage from '../views/pages/public/AboutPage'
import ContactPage from '../views/pages/public/ContactPage'
import RegisterPage from '../views/pages/public/RegisterPage'
import LoginPage from '../views/pages/public/LoginPage'
import PrivacyPolicyPage from '../views/pages/public/PrivacyPolicyPage'
import TermsPage from '../views/pages/public/TermsPage'
import StorageNotice from '../views/components/StorageNotice'
import type { Account } from '../models/auth'

type PublicPage = { path: string; label: string; component?: ComponentType }

const navPages: PublicPage[] = [
  { path: '/', label: 'Home', component: HomePage },
  { path: '/about', label: 'About Us', component: AboutPage },
  { path: '/contact', label: 'Contact Us', component: ContactPage },
  { path: '/register', label: 'Register', component: RegisterPage },
  { path: '/sign-in', label: 'Sign In' },
]
const legalPages: PublicPage[] = [
  { path: '/privacy', label: 'Privacy Policy', component: PrivacyPolicyPage },
  { path: '/terms', label: 'Terms of Use', component: TermsPage },
]
const pages = [...navPages, ...legalPages]
const footerColumns = [
  { title: 'Explore', links: [{ path: '/', label: 'Home' }, { path: '/about', label: 'About Us' }] },
  { title: 'Account', links: [{ path: '/register', label: 'Register' }, { path: '/sign-in', label: 'Sign In' }] },
  { title: 'Support', links: [{ path: '/contact', label: 'Contact Us' }] },
  { title: 'Legal', links: legalPages },
]
type Props = { onSignedIn: (account: Account) => void; notice: string }

export default function PublicPortal({ onSignedIn, notice }: Props) {
  const [path, setPath] = useState(() => window.location.hash.slice(1) || '/')
  const [menuOpen, setMenuOpen] = useState(false)
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    const navigate = () => { setPath(window.location.hash.slice(1) || '/'); setMenuOpen(false); window.scrollTo(0, 0); main.current?.focus({ preventScroll: true }) }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  // Workspace addresses (#/app/...) need a session, so signed-out visitors get the sign-in form.
  const signingIn = path === '/sign-in' || path.startsWith('/app')
  const page = pages.find(item => item.path === (signingIn ? '/sign-in' : path))
  useEffect(() => { document.title = `${page?.label ?? 'Page not found'} | Coffee Management` }, [page])
  const Page = page?.component
  const signInNotice = notice || (path.startsWith('/app') ? 'Sign in to continue to your workspace.' : '')
  return <div className="portal">
    <a className="skip-link" href="#content" onClick={event => { event.preventDefault(); main.current?.focus() }}>Skip to content</a>
    <header className="site-header">
      <a className="brand" href="#/" aria-label="Coffee Management home"><span className="brand-mark" aria-hidden="true">C</span><span className="brand-name">Coffee Management</span></a>
      <nav id="site-nav" aria-label="Main navigation" className={menuOpen ? 'open' : undefined} onClick={() => setMenuOpen(false)}>{navPages.filter(item => item.path !== '/sign-in' && item.path !== '/register').map(item => <a key={item.path} href={`#${item.path}`} aria-current={path === item.path ? 'page' : undefined}>{item.label}</a>)}</nav>
      <div className="header-actions">
        <a className="header-cta" href="#/sign-in" aria-current={signingIn ? 'page' : undefined}>Sign In</a>
        <a className="header-cta header-cta-solid" href="#/register" aria-current={path === '/register' ? 'page' : undefined}>Register</a>
        <button type="button" className="menu-toggle" aria-expanded={menuOpen} aria-controls="site-nav" onClick={() => setMenuOpen(open => !open)}>{menuOpen ? 'Close' : 'Menu'}</button>
      </div>
    </header>
    <main id="content" ref={main} tabIndex={-1} className="page-content">{signingIn ? <LoginPage onSignedIn={onSignedIn} notice={signInNotice} /> : Page ? <Page /> : <section className="text-page"><h1>Page not found</h1><p>This address does not match a page.</p><a className="button" href="#/">Return home</a></section>}</main>
    <footer className="site-footer">
      <div className="footer-columns">
        <p className="footer-tagline">Inventory. Orders.<br />Daily operations.</p>
        {footerColumns.map(column => <nav key={column.title} aria-label={column.title}><p className="footer-heading">{column.title}</p>{column.links.map(link => <a key={link.path} href={`#${link.path}`} aria-current={path === link.path ? 'page' : undefined}>{link.label}</a>)}</nav>)}
      </div>
      <p className="footer-wordmark" aria-hidden="true">Coffee Management</p>
    </footer>
    <StorageNotice />
  </div>
}
