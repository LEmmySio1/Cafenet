import type { ShopStatus } from '../../../models/auth'

const messages: Record<Exclude<ShopStatus, 'ACTIVE'>, { title: string; text: string }> = {
  DRAFT: { title: 'Your shop has not been submitted.', text: 'Finish your shop details and submit them for review. The workspace opens once the shop is approved.' },
  PENDING_REVIEW: { title: 'Your shop is waiting for review.', text: 'The platform team is reviewing your application. The workspace opens once the shop is approved.' },
  CHANGES_REQUESTED: { title: 'Changes were requested.', text: 'The platform team asked for changes before approving your shop. Update your details and submit them again.' },
  SUSPENDED: { title: 'This shop is suspended.', text: 'Shop tools are unavailable while the shop is suspended. Contact the platform team for details.' },
}

export default function ShopStatusPage({ status }: { status: Exclude<ShopStatus, 'ACTIVE'> }) {
  return <section><p className="eyebrow">Shop status</p><h1>{messages[status].title}</h1><p>{messages[status].text}</p></section>
}
