import { useEffect, useRef, useState } from 'react'
import Workspace from './controllers/Workspace'
import type { Account, Profile } from './models/auth'
import { onSessionExpired } from './services/api'
import { getAccount, signOut } from './services/auth'
import AcceptInvitationPage from './views/pages/public/AcceptInvitationPage'
import HomePage from './views/pages/public/HomePage'
import LoginPage from './views/pages/public/LoginPage'
import './App.css'

const isHomeHash = () => ['', '#/', '#top', '#workflow'].includes(window.location.hash)

const readInvitationToken = () => /^#\/accept-invitation\/([a-zA-Z0-9_-]+)$/.exec(window.location.hash)?.[1]

export default function App() {
  const [account, setAccount] = useState<Account | null>(null)
  const [notice, setNotice] = useState('')
  const [invitationToken, setInvitationToken] = useState(readInvitationToken)
  const [home, setHome] = useState(isHomeHash)
  const signOutAttempt = useRef(0)

  useEffect(() => {
    const update = () => {
      setInvitationToken(readInvitationToken())
      setHome(isHomeHash())
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  useEffect(() =>
    onSessionExpired(() => {
      setAccount(null)
      setNotice('Your session ended. Sign in again to continue.')
      if (!readInvitationToken()) window.location.hash = '#/sign-in'
    }), [])
  useEffect(() => {
    if (invitationToken) document.title = 'Accept invitation | Coffee Management'
    else if (!account) document.title = home ? 'CafeNet | Coffee operations' : 'Sign in | Coffee Management'
  }, [account, invitationToken, home])

  const signedIn = (next: Account) => {
    signOutAttempt.current += 1
    setNotice('')
    setAccount(next)
    window.location.hash = '#/app'
  }
  const leave = async () => {
    const attempt = ++signOutAttempt.current
    const revocation = signOut()
    setAccount(null)
    setNotice('Signing out…')
    if (!readInvitationToken()) window.location.hash = '#/sign-in'
    try {
      await revocation
      if (attempt === signOutAttempt.current) setNotice('You have signed out.')
    } catch {
      if (attempt === signOutAttempt.current) setNotice('You signed out of this tab. The server could not confirm that it ended the session.')
    }
  }
  const updateAccount = ({ firstName, lastName, email }: Profile) => {
    setAccount(current => current && { ...current, user: { ...current.user, firstName, lastName, email } })
  }
  const updateShopName = (shopId: string, shopName: string) => {
    setAccount(current => current && {
      ...current,
      memberships: current.memberships.map(membership =>
        membership.shopId === shopId ? { ...membership, shopName } : membership),
    })
  }
  const refreshAccount = async (signal: AbortSignal) => {
    const updated = await getAccount(signal)
    if (!signal.aborted) setAccount(updated)
  }

  if (invitationToken) return <main className="page-enter" key="invitation">
    <AcceptInvitationPage key={invitationToken} token={invitationToken} account={account} onSignOut={leave} refreshAccount={refreshAccount} />
  </main>
  if (account) return <Workspace account={account} onSignOut={leave} onProfileSaved={updateAccount} onShopNameSaved={updateShopName} />
  if (home) return <HomePage />
  return <main className="page-enter" key="sign-in"><LoginPage onSignedIn={signedIn} notice={notice} /></main>
}
