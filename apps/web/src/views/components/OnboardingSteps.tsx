import { useState } from 'react'
import useAutoplay from './useAutoplay'
import accountArt from '../../assets/illustrations/account.svg'
import recipeArt from '../../assets/illustrations/recipe.svg'
import storefrontArt from '../../assets/illustrations/storefront.svg'
import teamArt from '../../assets/illustrations/team.svg'

const steps = [
  { image: accountArt, title: 'Create your account', text: 'Register with your name and email address, then verify your email.' },
  { image: storefrontArt, title: 'Submit your shop', text: 'Send your shop details for review. Your shop goes live only after approval.' },
  { image: recipeArt, title: 'Set up your menu', text: 'Add ingredients, suppliers and the recipe behind each drink.' },
  { image: teamArt, title: 'Invite your team', text: 'Managers and employees join through an invitation from your shop.' },
]

// 'stage' highlights one step at a time and advances on its own; 'list' shows every step for reading pages.
export default function OnboardingSteps({ variant = 'list' }: { variant?: 'list' | 'stage' }) {
  const [focused, setFocused] = useState(false)
  const { index: active, setIndex, running } = useAutoplay(steps.length, 4500, variant === 'list' || focused)
  if (variant === 'list') return <ol className="steps">{steps.map((step, index) => <li key={step.title}>
    <span className="step-number" aria-hidden="true">{index + 1}</span>
    <div><h3>{step.title}</h3><p>{step.text}</p></div>
  </li>)}</ol>
  return <div className={running ? 'step-show' : 'step-show is-paused'} onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}>
    <ol className="step-stage">{steps.map((step, index) => <li key={step.title} className={index === active ? 'stage-step active' : 'stage-step'}>
      <button type="button" aria-current={index === active ? 'step' : undefined} onClick={() => setIndex(index)}>
        {index === active && <span key={active} className="stage-progress" aria-hidden="true" />}
        <span className="stage-index">Step {index + 1}</span>
        <span className="stage-title">{step.title}</span>
        <img className="stage-image" src={step.image} alt="" />
        <span className="stage-text">{step.text}</span>
      </button>
    </li>)}</ol>
  </div>
}
