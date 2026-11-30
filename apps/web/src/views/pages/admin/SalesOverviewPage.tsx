import type { Membership } from '../../../models/auth'
import ReportPage from '../shared/ReportPage'

export default function SalesOverviewPage({ membership }: { membership?: Membership }) {
  return <><ReportPage membership={membership} kind="sales" title="Sales Overview" /><p><a className="button button-secondary" href="#/app/best-sellers">View best sellers by quantity or sales</a></p></>
}
