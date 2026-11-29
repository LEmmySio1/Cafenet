import ThemeSwitch from '../../components/ThemeSwitch'
import { useRef, useState } from 'react'
import hero from '../../../assets/coffee-counter.webp'
import latteArt from '../../../assets/coffee-latte-art.webp'
import pourOver from '../../../assets/coffee-pour-over.webp'

export default function HomePage() {
  const main = useRef<HTMLElement>(null)
  const [slideshowPaused, setSlideshowPaused] = useState(false)
  return <div className="coffee-home" id="top">
    <a className="skip-link" href="#home-main" onClick={event => { event.preventDefault(); main.current?.focus() }}>Skip to content</a>
    <header className="coffee-header">
      <a className="coffee-brand" href="#top">CafeNet<span> / </span>Coffee operations</a>
      <nav aria-label="Homepage">
        <a href="#workflow">How it works</a>
        <a className="coffee-pill" href="#/sign-in">Staff sign in <span aria-hidden="true">↗</span></a>
        <ThemeSwitch />
      </nav>
    </header>
    <main ref={main} id="home-main" tabIndex={-1}>
      <section className="coffee-hero" data-paused={slideshowPaused}>
        <img src={hero} alt="" fetchPriority="high" />
        {[latteArt, pourOver].map(photo => (
          <picture className="coffee-hero-slide" key={photo}>
            <source media="(prefers-reduced-motion: no-preference)" srcSet={photo} />
            <img alt="" fetchPriority="low" />
          </picture>
        ))}
        <div className="coffee-hero-copy">
          <p className="coffee-label">Point of sale &amp; inventory</p>
          <h1>Run your<br />coffee shop.</h1>
          <p>Take orders, track ingredients, and see how the day is going from one workspace.</p>
          <div className="record-actions">
            <a className="coffee-pill" href="#/sign-in">Staff sign in <span aria-hidden="true">↗</span></a>
            <button type="button" className="slideshow-pause" onClick={() => setSlideshowPaused(paused => !paused)}>
              {slideshowPaused ? 'Resume slideshow' : 'Pause slideshow'}
            </button>
          </div>
        </div>
      </section>
      <section className="coffee-section" id="workflow" aria-labelledby="workflow-title">
        <div className="coffee-intro">
          <p className="coffee-label">The daily workflow</p>
          <h2 id="workflow-title">From the first order to the last stock check.</h2>
        </div>
        <div className="coffee-workflows">
          <article><h3>Serve orders</h3><p>Ring up drinks by size, follow orders through preparation, and print receipts.</p></article>
          <article><h3>Track ingredients</h3><p>Connect recipes to stock, receive deliveries by batch, and see what is running low or nearing expiry.</p></article>
          <article><h3>Review the day</h3><p>Check net sales, served orders, and best sellers. Review stock changes and staff activity.</p></article>
        </div>
      </section>
      <section className="coffee-close">
        <div className="coffee-section coffee-intro">
          <div><p className="coffee-label">Shop workspace</p><h2>Ready for your shift?</h2></div>
          <div><a className="coffee-pill" href="#/sign-in">Staff sign in <span aria-hidden="true">↗</span></a>
            <p>New staff join through an invitation from their shop.</p></div>
        </div>
      </section>
    </main>
    <footer className="coffee-section coffee-footer"><a href="#top">CafeNet</a><a href="#workflow">How it works</a></footer>
  </div>
}
