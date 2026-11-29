import type { Membership } from '../../../models/auth'
import ReportPage from '../shared/ReportPage'

export default function BestSellersPage({ membership }: { membership?: Membership }) {
  return <ReportPage membership={membership} kind="best-sellers" title="Best Sellers & Trends" />
}
