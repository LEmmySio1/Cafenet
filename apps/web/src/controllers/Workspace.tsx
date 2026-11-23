import { useEffect, useState } from 'react'
import { shopRoleLabels, type Account } from '../models/auth'
import WorkspaceLayout from '../views/layouts/WorkspaceLayout'
import ChooseWorkspacePage, { type WorkspaceChoice } from '../views/pages/shared/ChooseWorkspacePage'
import ShopStatusPage from '../views/pages/shared/ShopStatusPage'
import { accountRoutes, allowedRoutes, platformRoutes, shopRoutes } from './workspaceNavigation'

const readSlug = () => window.location.hash.replace(/^#\/app\/?/, '') || 'dashboard'

type Props = { account: Account; onSignOut: () => void }

export default function Workspace({ account, onSignOut }: Props) {
  const choices = account.memberships.length + (account.isPlatformAdmin ? 1 : 0)
  const [choice, setChoice] = useState<WorkspaceChoice | null>(() => {
    if (choices !== 1) return null
    return account.isPlatformAdmin ? { kind: 'platform' } : { kind: 'shop', membership: account.memberships[0]! }
  })
  const [slug, setSlug] = useState(readSlug)
  useEffect(() => {
    const update = () => setSlug(readSlug())
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  const choose = (next: WorkspaceChoice | null) => {
    setChoice(next)
    window.location.hash = '#/app/dashboard'
  }

  const membership = choice?.kind === 'shop' ? choice.membership : null
  const active = !membership || membership.shopStatus === 'ACTIVE'
  const items = !choice || !active ? [] : membership ? allowedRoutes(shopRoutes, membership.permissions) : platformRoutes
  const route = [...items, ...accountRoutes].find(item => item.slug === slug)
  useEffect(() => {
    document.title = `${!choice ? 'Choose a workspace' : route?.label ?? 'Page not available'} | Coffee Management`
  }, [choice, route])

  if (!choice) return <main className="workspace-choose"><ChooseWorkspacePage account={account} onChoose={choose} onSignOut={onSignOut} /></main>
  const Page = route?.component
  return <WorkspaceLayout
    workspaceName={membership ? membership.shopName : 'Platform console'}
    workspaceDetail={membership ? shopRoleLabels[membership.role] : 'Platform administrator'}
    userName={`${account.user.firstName} ${account.user.lastName}`}
    items={items}
    accountItems={accountRoutes}
    current={slug}
    onSwitch={choices > 1 ? () => choose(null) : undefined}
    onSignOut={onSignOut}>
    {membership && membership.shopStatus !== 'ACTIVE' && !route
      ? <ShopStatusPage status={membership.shopStatus} />
      : Page ? <Page /> : <section><h1>Page not available</h1><p>This page is not part of your workspace.</p><a className="button" href="#/app/dashboard">Go to dashboard</a></section>}
  </WorkspaceLayout>
}
