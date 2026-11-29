import type { Membership } from '../../../models/auth'
import ReportPage from '../shared/ReportPage'

export default function AuditLogsPage({ membership }: { membership?: Membership }) {
  return <ReportPage membership={membership} kind="audit" title="Audit Logs" />
}
