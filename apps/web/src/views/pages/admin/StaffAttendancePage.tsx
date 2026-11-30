import type { Membership } from '../../../models/auth'
import WorkforcePage from '../shared/WorkforcePage'

export default function StaffAttendancePage({membership}:{membership?:Membership}) {
  return <WorkforcePage membership={membership} view="attendance" title="Staff Attendance"/>
}
