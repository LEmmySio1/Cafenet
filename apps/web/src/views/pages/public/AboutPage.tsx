import aboutStoryArt from '../../../assets/illustrations/about-story.svg'
import expiryArt from '../../../assets/illustrations/expiry.svg'
import privateArt from '../../../assets/illustrations/private.svg'
import teamArt from '../../../assets/illustrations/team.svg'

const principles = [
  { image: expiryArt, title: 'Accurate stock', text: 'Every delivery is recorded as a dated batch, and the oldest usable stock is used first.' },
  { image: teamArt, title: 'Clear roles', text: 'Owners, managers and employees each see the tools their work needs, and nothing more.' },
  { image: privateArt, title: 'Private records', text: 'Each shop’s records stay with its own team. Public pages show only what a shop chooses to publish.' },
]
const progress = [
  { label: 'Public portal', status: 'Available' },
  { label: 'Sign-in and role workspaces', status: 'Available' },
  { label: 'Shop registration and review', status: 'Next' },
  { label: 'Inventory, recipes and expiry tracking', status: 'Planned' },
  { label: 'Point of sale and orders', status: 'Planned' },
  { label: 'Public shop pages for customers', status: 'Planned' },
]

export default function AboutPage() {
  return <div className="page">
    <section className="page-hero" aria-labelledby="about-title">
      <div className="page-hero-copy">
        <p className="eyebrow">About the system</p>
        <h1 id="about-title">Built around the work of a coffee shop.</h1>
        <p className="intro">This project began with Twelve Coffee Digos and the need to replace manual ingredient tracking with clearer digital records.</p>
        <p>The workspace connects inventory, recipes, orders and staff operations. Its next direction is to support independent coffee shops, each with their own team, records and customizable public page.</p>
      </div>
      <img className="page-hero-art" src={aboutStoryArt} alt="" />
    </section>

    <section className="page-section" aria-labelledby="principles-title">
      <p className="eyebrow">What guides it</p>
      <h2 id="principles-title" className="section-title">Three rules behind every screen.</h2>
      <div className="card-grid">{principles.map(item => <article key={item.title} className="info-card">
        <div className="info-card-art"><img src={item.image} alt="" /></div>
        <h3>{item.title}</h3><p>{item.text}</p>
      </article>)}</div>
    </section>

    <section className="page-section progress-section" aria-labelledby="progress-title">
      <div>
        <p className="eyebrow">Where we are today</p>
        <h2 id="progress-title" className="section-title">Built in stages, tested at each one.</h2>
        <p className="section-lead">The public portal and sign-in are available. Shop registration and operational features are still being developed.</p>
      </div>
      <ol className="progress">{progress.map(item => <li key={item.label}><span>{item.label}</span><span className={`status status-${item.status.toLowerCase()}`}>{item.status}</span></li>)}</ol>
    </section>
  </div>
}
