import type { Membership } from '../../../models/auth'
import ReportPage from '../shared/ReportPage'

export default function ManagerDashboardPage({ membership }: { membership?: Membership }) {
  return <ReportPage membership={membership} kind="dashboard" title="Dashboard" />
}
