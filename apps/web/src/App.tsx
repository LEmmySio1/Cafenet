import { useEffect, useState } from 'react'
import PublicPortal from './controllers/PublicPortal'
import Workspace from './controllers/Workspace'
import type { Account } from './models/auth'
import { onSessionExpired } from './services/api'
import { signOut } from './services/auth'
import './App.css'

export default function App() {
  const [account, setAccount] = useState<Account | null>(null)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    onSessionExpired(() => {
      setAccount(null)
      setNotice('Your session ended. Sign in again to continue.')
      window.location.hash = '#/sign-in'
    })
  }, [])
  const signedIn = (next: Account) => {
    setNotice('')
    setAccount(next)
    window.location.hash = '#/app'
  }
  const leave = async () => {
    await signOut()
    setAccount(null)
    setNotice('You have signed out.')
    window.location.hash = '#/sign-in'
  }
  return account ? <Workspace account={account} onSignOut={leave} /> : <PublicPortal onSignedIn={signedIn} notice={notice} />
}
