import { useEffect, useState } from 'react'

const reducedQuery = '(prefers-reduced-motion: reduce)'

// Advances an index on a timer, always playing except when the user prefers reduced motion, the tab is hidden or the caller pauses it,
// and any manual change restarts the countdown because the timer depends on the current index.
export default function useAutoplay(count: number, delay: number, paused: boolean) {
  const [index, setIndex] = useState(0)
  const [reduced, setReduced] = useState(() => window.matchMedia(reducedQuery).matches)
  const [hidden, setHidden] = useState(() => document.hidden)
  useEffect(() => {
    const media = window.matchMedia(reducedQuery)
    const onMotion = () => setReduced(media.matches)
    const onVisibility = () => setHidden(document.hidden)
    media.addEventListener('change', onMotion)
    document.addEventListener('visibilitychange', onVisibility)
    return () => { media.removeEventListener('change', onMotion); document.removeEventListener('visibilitychange', onVisibility) }
  }, [])
  const running = !paused && !reduced && !hidden && count > 1
  useEffect(() => {
    if (!running) return
    const timer = window.setTimeout(() => setIndex(current => (current + 1) % count), delay)
    return () => window.clearTimeout(timer)
  }, [index, running, count, delay])
  const safeIndex = Math.min(index, Math.max(0, count - 1))
  return { index: safeIndex, setIndex, running, reduced }
}
