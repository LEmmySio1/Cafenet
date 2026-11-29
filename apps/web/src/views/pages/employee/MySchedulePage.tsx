import type { Membership } from '../../../models/auth'
import WorkforcePage from '../shared/WorkforcePage'

export default function MySchedulePage({membership}:{membership?:Membership}) {
  return <WorkforcePage membership={membership} view="my-schedule" title="My Schedule"/>
}
