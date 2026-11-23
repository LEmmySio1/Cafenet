import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import heroCoffeeArt from '../../../assets/illustrations/hero-coffee.svg'
import counterArt from '../../../assets/illustrations/counter.svg'
import batchesArt from '../../../assets/illustrations/batches.svg'
import expiryArt from '../../../assets/illustrations/expiry.svg'
import recipeArt from '../../../assets/illustrations/recipe.svg'
import receiptArt from '../../../assets/illustrations/receipt.svg'
import teamArt from '../../../assets/illustrations/team.svg'
import scheduleArt from '../../../assets/illustrations/schedule.svg'
import storefrontArt from '../../../assets/illustrations/storefront.svg'
import privateArt from '../../../assets/illustrations/private.svg'
import roleOwnerArt from '../../../assets/illustrations/role-owner.svg'
import roleManagerArt from '../../../assets/illustrations/role-manager.svg'
import roleEmployeeArt from '../../../assets/illustrations/role-employee.svg'
import rolePlatformArt from '../../../assets/illustrations/role-platform.svg'
import roleCustomerArt from '../../../assets/illustrations/role-customer.svg'
import Icon from '../../components/Icon'
import OnboardingSteps from '../../components/OnboardingSteps'
import useAutoplay from '../../components/useAutoplay'

const benefits: { tab: string; summary: string; cards: { image: string; title: string; text: string }[] }[] = [
  { tab: 'Inventory', summary: 'Batches, expiry and restocking', cards: [
    { image: batchesArt, title: 'Stock in batches', text: 'Receive deliveries as batches with their expiry dates, so you know exactly what is on the shelf.' },
    { image: expiryArt, title: 'Oldest stock first', text: 'Usable stock is consumed earliest-expiry first, and expired stock is blocked from use.' },
  ] },
  { tab: 'Orders', summary: 'Recipes, sales and receipts', cards: [
    { image: recipeArt, title: 'A recipe behind every drink', text: 'Each drink size lists its ingredients, so preparing an order deducts exactly what it uses.' },
    { image: receiptArt, title: 'Sales kept as sold', text: 'Orders keep the drink name and price at the time of sale, even after the menu changes.' },
  ] },
  { tab: 'Team', summary: 'Roles, shifts and attendance', cards: [
    { image: teamArt, title: 'Roles that fit the counter', text: 'Owners, managers and employees each see the tools their role needs, and nothing more.' },
    { image: scheduleArt, title: 'Attendance and schedules', text: 'Employees see their own shifts and hours; managers see the whole team.' },
  ] },
  { tab: 'Shop page', summary: 'Your public menu, private records', cards: [
    { image: storefrontArt, title: 'A page for your customers', text: 'Publish your menu, opening hours and story once your shop is approved.' },
    { image: privateArt, title: 'Private by default', text: 'Recipes, costs, stock levels and staff records never appear on your public page.' },
  ] },
]
const roles: { image: string; name: string; text: string }[] = [
  { image: roleOwnerArt, name: 'Owners', text: 'Set up the shop, publish its page, invite managers and see every record.' },
  { image: roleManagerArt, name: 'Managers', text: 'Run the day: stock, suppliers, menu and recipes, schedules and staff accounts.' },
  { image: roleEmployeeArt, name: 'Employees', text: 'Take orders at the point of sale, request restocks and check their own schedule.' },
  { image: rolePlatformArt, name: 'Platform team', text: 'Review new shops before they go live and suspend shops that break the terms.' },
  { image: roleCustomerArt, name: 'Customers', text: 'Browse approved shops and their menus without creating an account.' },
]
const questions = [
  { q: 'How do I get an account?', a: 'Registration is not open yet. Accounts are currently set up by the platform team. Staff will later join through an invitation from their shop.' },
  { q: 'Can one account work in more than one shop?', a: 'Yes. Your role is set per shop, so you can own one shop and work in another. After signing in, you choose which shop to open.' },
  { q: 'Who can see my shop’s records?', a: 'Only your shop’s team, according to their role. Other shops never see them, and platform administrators access them only for support.' },
  { q: 'What does an employee see?', a: 'The point of sale, orders, stock levels, their own restock requests, attendance and schedule.' },
  { q: 'Why was I signed out after reloading?', a: 'Your sign-in is kept only in the open tab for security. Reloading or closing it signs you out, and every session ends after 8 hours.' },
  { q: 'Does the portal use cookies?', a: 'No. It uses no cookies or trackers, only one browser setting that remembers you closed the storage notice.' },
]

// Hash routing owns '#', so in-page jumps scroll directly instead of using fragment links.
function jumpTo(id: string) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  document.getElementById(id)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
}

export default function HomePage() {
  const [tab, setTab] = useState(0)
  // Arrow keys move between topics, as expected for tabs; focus follows the selection.
  const moveTab = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? benefits.length - 1 : step === undefined ? null : (tab + step + benefits.length) % benefits.length
    if (next === null) return
    event.preventDefault()
    setTab(next)
    document.getElementById(`benefit-tab-${next}`)?.focus()
  }
  const [openRole, setOpenRole] = useState<number | null>(null)
  const track = useRef<HTMLUListElement>(null)
  const [visible, setVisible] = useState(1)
  const [focused, setFocused] = useState(false)
  // A slide position is the first fully visible card; the last position shows the final card at the right edge.
  const positions = Math.max(1, roles.length - visible + 1)
  const slideshow = useAutoplay(positions, 5000, focused || openRole !== null)
  const step = () => {
    const card = track.current?.querySelector('li')
    return (card?.offsetWidth ?? 300) + parseFloat(getComputedStyle(track.current ?? document.body).columnGap || '16')
  }
  useEffect(() => {
    const element = track.current
    if (!element) return
    const measure = () => setVisible(Math.max(1, Math.floor((element.clientWidth + 1) / step())))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    track.current?.scrollTo({ left: slideshow.index * step(), behavior: slideshow.reduced ? 'auto' : 'smooth' })
  }, [slideshow.index, slideshow.reduced])
  // Swipes and trackpad scrolls settle on a card; sync the dots once scrolling stops.
  const settle = useRef<number | undefined>(undefined)
  const onScroll = () => {
    window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => {
      const element = track.current
      if (!element) return
      const atEnd = element.scrollLeft >= element.scrollWidth - element.clientWidth - 2
      const next = atEnd ? positions - 1 : Math.min(positions - 1, Math.round(element.scrollLeft / step()))
      if (next !== slideshow.index) slideshow.setIndex(next)
    }, 160)
  }
  const go = (direction: number) => slideshow.setIndex((slideshow.index + direction + positions) % positions)
  return <div className="home">
    <section className="stage" aria-labelledby="stage-title">
      <div className="stage-copy">
        <span className="tag">In development</span>
        <h1 id="stage-title">Coffee Management</h1>
        <p>The workspace for independent coffee shops. Stock, orders and staff, kept together in one place.</p>
        <div className="stage-actions"><a className="button" href="#/register">Explore registration</a><a className="stage-link" href="#/sign-in">Sign in <span aria-hidden="true">→</span></a></div>
      </div>
      <div className="stage-product"><img src={heroCoffeeArt} alt="" /></div>
      <nav className="stage-nav" aria-label="On this page">
        <button type="button" onClick={() => jumpTo('benefits')}>Features</button>
        <button type="button" onClick={() => jumpTo('roles')}>Roles</button>
        <button type="button" onClick={() => jumpTo('how-it-works')}>How it works</button>
        <button type="button" onClick={() => jumpTo('faq')}>FAQ</button>
      </nav>
    </section>

    <section className="statement" aria-label="Introduction">
      <figure className="statement-art"><img src={counterArt} alt="" /><figcaption className="statement-caption"><Icon name="heart" size={16} />Made for the people<br />behind the counter</figcaption></figure>
      <div>
        <p className="statement-text">Start every day knowing what is in stock, what was served and who is on shift. Coffee Management brings ingredients, orders and your team into one calm workspace, built for the pace of a coffee counter.</p>
        <div className="workspace-sketch" aria-hidden="true">
          <div className="sketch-side"><span /><span /><span /><span /><span /></div>
          <div className="sketch-main"><span className="sketch-title" /><div className="sketch-cards"><span /><span /><span /></div><div className="sketch-rows"><span /><span /><span /><span /></div></div>
        </div>
      </div>
    </section>

    <section id="benefits" className="benefits" aria-labelledby="benefits-title">
      <div className="benefits-intro">
        <h2 id="benefits-title" className="section-title">Benefits you’ll love.<br />Built for your shop.</h2>
        <div className="benefit-tabs" role="tablist" aria-label="Benefit topics" aria-orientation="vertical" style={{ '--active': tab } as CSSProperties} onKeyDown={moveTab}>
          <span className="tab-indicator" aria-hidden="true" />
          {benefits.map((item, index) => <button key={item.tab} id={`benefit-tab-${index}`} type="button" role="tab" aria-selected={index === tab} aria-controls="benefit-panel" tabIndex={index === tab ? 0 : -1} onClick={() => setTab(index)}>
            <span className="tab-number">{String(index + 1).padStart(2, '0')}</span>
            <span className="tab-label">{item.tab}</span>
            <span className="tab-summary">{item.summary}</span>
          </button>)}
        </div>
      </div>
      <div key={tab} id="benefit-panel" className="benefit-cards" role="tabpanel" aria-labelledby={`benefit-tab-${tab}`}>{benefits[tab]!.cards.map(card => <article key={card.title} className="benefit-card">
        <div><h3>{card.title}</h3><p>{card.text}</p></div>
        <div className="benefit-visual"><img src={card.image} alt="" /></div>
      </article>)}</div>
    </section>

    <section id="roles" className="roles" aria-labelledby="roles-title">
      <h2 id="roles-title" className="section-title">Make every shift run smoothly with one workspace. Built for every role behind the counter.</h2>
      <div className={slideshow.running ? 'slideshow' : 'slideshow is-paused'} onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}>
        <ul className="role-track" ref={track} onScroll={onScroll} aria-label="Roles">{roles.map((role, index) => <li key={role.name} className="role-card">
          <img className="role-visual" src={role.image} alt="" />
          <h3>{role.name}</h3>
          <button type="button" className="role-toggle" aria-expanded={openRole === index} aria-label={`${openRole === index ? 'Hide' : 'Show'} details for ${role.name}`} onClick={() => setOpenRole(openRole === index ? null : index)}><Icon name="plus" size={16} /></button>
          {openRole === index && <p className="role-detail">{role.text}</p>}
        </li>)}</ul>
        <div className="slideshow-controls">
          <button type="button" className="round-button" aria-label="Previous slide" onClick={() => go(-1)}><Icon name="left" /></button>
          <div className="slide-dots">{Array.from({ length: positions }, (_, index) => <button key={index} type="button" className={index === slideshow.index ? 'slide-dot active' : 'slide-dot'} aria-label={`Show ${roles[index]!.name}`} aria-current={index === slideshow.index ? 'true' : undefined} onClick={() => slideshow.setIndex(index)}><span className="dot-track" aria-hidden="true">{index === slideshow.index && <span key={slideshow.index} className="dot-progress" />}</span></button>)}</div>
          <button type="button" className="round-button" aria-label="Next slide" onClick={() => go(1)}><Icon name="right" /></button>
        </div>
      </div>
    </section>

    <section id="how-it-works" className="how" aria-labelledby="how-title">
      <h2 id="how-title" className="section-title">From sign-up to your first order</h2>
      <p className="how-intro">Every shop is reviewed before it goes live, so customers only ever see real businesses.</p>
      <OnboardingSteps variant="stage" />
    </section>

    <section id="faq" className="faq-band" aria-labelledby="faq-title">
      <div className="faq-contact"><p>Have any questions?</p><a href="#/contact">Contact us <span aria-hidden="true">›</span></a></div>
      <div className="faq-card">
        <h2 id="faq-title">Frequently Asked Questions</h2>
        <p>Quick answers about accounts, roles and how your shop’s records are handled.</p>
        {questions.map(item => <details key={item.q}><summary>{item.q}</summary><p>{item.a}</p></details>)}
      </div>
    </section>
  </div>
}
