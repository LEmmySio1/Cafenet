import type { Membership } from '../../../models/auth'
import ReportPage from '../shared/ReportPage'

export default function EmployeeDashboardPage({ membership }: { membership?: Membership }) {
  return <ReportPage membership={membership} kind="dashboard" title="Dashboard" />
}
