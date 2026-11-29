import type { Membership } from '../../../models/auth'
import WorkforcePage from '../shared/WorkforcePage'

export default function MyAttendancePage({membership}:{membership?:Membership}) {
  return <WorkforcePage membership={membership} view="my-attendance" title="My Attendance"/>
}
