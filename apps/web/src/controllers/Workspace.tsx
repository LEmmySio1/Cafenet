import { useEffect, useState } from 'react'
import { shopRoleLabels, type Account, type Profile } from '../models/auth'
import WorkspaceLayout from '../views/layouts/WorkspaceLayout'
import useShopNotifications from './useShopNotifications'
import { accountRoutes, allowedRoutes, shopRoutes } from './workspaceNavigation'

const readSlug = () => /^#\/app\/([a-z-]+)$/.exec(window.location.hash)?.[1] ?? 'dashboard'

type Props = {
  account: Account
  onSignOut: () => void
  onProfileSaved: (profile: Profile) => void
  onShopNameSaved: (shopId: string, shopName: string) => void
}

export default function Workspace({ account, onSignOut, onProfileSaved, onShopNameSaved }: Props) {
  const [slug, setSlug] = useState(readSlug)
  useEffect(() => {
    const update = () => setSlug(readSlug())
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])

  const membership = account.memberships[0]
  const active = membership?.shopStatus === 'ACTIVE'
  const items = active ? allowedRoutes(shopRoutes, membership.permissions) : []
  const route = [...accountRoutes, ...items].find(item => item.slug === slug)
  const notifications = useShopNotifications(active && membership.permissions.includes('notifications.view') ? membership.shopId : undefined)
  const alerts = notifications.data
  const title = route?.label ?? (active ? 'Page not available' : 'Shop access')
  useEffect(() => { document.title = `${title} | Coffee Management` }, [title])

  const Page = route?.component
  return <WorkspaceLayout
    workspaceName={membership?.shopName ?? 'Coffee Management'}
    workspaceDetail={active ? shopRoleLabels[membership.role] : 'Account settings'}
    userName={`${account.user.firstName} ${account.user.lastName}`}
    items={items.filter(item => !item.hideFromSidebar && !(item.hideFromSidebarWith && membership?.permissions.includes(item.hideFromSidebarWith)))}
    accountItems={accountRoutes.filter(item => !item.hideFromSidebar)}
    current={slug}
    onSignOut={onSignOut}
    alertBanner={alerts && (alerts.criticalCount > 0 || alerts.warningCount > 0) ? <aside className="shop-alert-banner" aria-label="Open stock alerts">
      <a href="#/app/notifications" className="text-link">{alerts.criticalCount} critical · {alerts.warningCount} warning stock alerts</a>
    </aside> : undefined}>
    {Page
      ? <Page onProfileSaved={onProfileSaved} onShopNameSaved={onShopNameSaved} membership={active ? membership : undefined} currentUserId={account.user.id} notifications={notifications} />
      : active
        ? <section><h1>Page not available</h1><p>This page is outside your workspace permissions.</p><a className="button" href="#/app">Go to dashboard</a></section>
        : <section><h1>Shop access unavailable</h1><p>Ask an owner or manager about access to the shop.</p></section>}
  </WorkspaceLayout>
}
