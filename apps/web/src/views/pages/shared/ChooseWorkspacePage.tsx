import { shopRoleLabels, shopStatusLabels, type Account, type Membership } from '../../../models/auth'

export type WorkspaceChoice = { kind: 'platform' } | { kind: 'shop'; membership: Membership }
type Props = { account: Account; onChoose: (choice: WorkspaceChoice) => void; onSignOut: () => void }

export default function ChooseWorkspacePage({ account, onChoose, onSignOut }: Props) {
  const empty = !account.isPlatformAdmin && account.memberships.length === 0
  return <section className="text-page choose-page">
    <p className="eyebrow">Signed in as {account.user.email}</p>
    <h1>{empty ? 'No workspace yet.' : 'Choose a workspace.'}</h1>
    {empty
      ? <><p className="intro">Your account is not linked to an active shop.</p><p>Ask your shop owner to add you, or wait until your shop has been approved.</p></>
      : <ul className="workspace-list">
          {account.isPlatformAdmin && <li><button type="button" className="workspace-option" onClick={() => onChoose({ kind: 'platform' })}><span className="option-name">Platform console</span><span className="option-meta">Platform administrator</span></button></li>}
          {account.memberships.map(membership => <li key={membership.shopId}><button type="button" className="workspace-option" onClick={() => onChoose({ kind: 'shop', membership })}>
            <span className="option-name">{membership.shopName}</span>
            <span className="option-meta">{shopRoleLabels[membership.role]}{membership.shopStatus === 'ACTIVE' ? '' : ` · ${shopStatusLabels[membership.shopStatus]}`}</span>
          </button></li>)}
        </ul>}
    <div className="page-actions"><button type="button" className="button button-secondary" onClick={onSignOut}>Sign out</button></div>
  </section>
}
