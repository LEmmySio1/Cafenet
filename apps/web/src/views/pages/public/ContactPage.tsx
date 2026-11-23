import accountArt from '../../../assets/illustrations/account.svg'
import contactArt from '../../../assets/illustrations/contact.svg'
import storefrontArt from '../../../assets/illustrations/storefront.svg'
import teamArt from '../../../assets/illustrations/team.svg'

const routes = [
  { image: storefrontArt, title: 'Coffee shop owners', text: 'Read how onboarding will work before registration opens.', href: '#/register', link: 'How registration works' },
  { image: teamArt, title: 'Shop staff', text: 'Your access comes from your shop. Sign in with the account set up for you.', href: '#/sign-in', link: 'Sign in' },
  { image: accountArt, title: 'Your information', text: 'See what is collected, how long it is kept and the rights you have.', href: '#/privacy', link: 'Privacy Policy' },
]

export default function ContactPage() {
  return <div className="page">
    <section className="page-hero" aria-labelledby="contact-title">
      <div className="page-hero-copy">
        <p className="eyebrow">Contact us</p>
        <h1 id="contact-title">Get in touch.</h1>
        <p className="intro">An official contact channel has not been published yet.</p>
        <p>Support details will appear here once they are available. Until then, the pages below answer the most common questions.</p>
      </div>
      <img className="page-hero-art" src={contactArt} alt="" />
    </section>

    <section className="page-section" aria-labelledby="routes-title">
      <p className="eyebrow">Find the right place</p>
      <h2 id="routes-title" className="section-title">Where to go for what you need.</h2>
      <div className="card-grid">{routes.map(item => <article key={item.title} className="info-card">
        <div className="info-card-art"><img src={item.image} alt="" /></div>
        <h3>{item.title}</h3><p>{item.text}</p>
        <a className="button button-secondary" href={item.href}>{item.link}</a>
      </article>)}</div>
    </section>
  </div>
}
