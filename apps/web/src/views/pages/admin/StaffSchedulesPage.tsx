import type { Membership } from '../../../models/auth'
import WorkforcePage from '../shared/WorkforcePage'

export default function StaffSchedulesPage({membership}:{membership?:Membership}) {
  return <WorkforcePage membership={membership} view="schedules" title="Staff Schedules"/>
}
