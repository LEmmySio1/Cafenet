import { useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

const storageKey = 'cafenet-appearance'
type Appearance = 'system' | 'light' | 'dark'

function readAppearance(): Appearance {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // The browser may disable storage.
  }
  return 'system'
}

let appearance = readAppearance()
document.documentElement.dataset.appearance = appearance

const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
const readSystemTheme = () => systemTheme.matches

function subscribeToSystemTheme(notify: () => void) {
  systemTheme.addEventListener('change', notify)
  return () => systemTheme.removeEventListener('change', notify)
}

export default function ThemeSwitch() {
  const [selected, setSelected] = useState(appearance)
  const systemIsDark = useSyncExternalStore(subscribeToSystemTheme, readSystemTheme)
  const isDark = selected === 'system' ? systemIsDark : selected === 'dark'

  function setAppearance(next: 'light' | 'dark') {
    appearance = next
    document.documentElement.dataset.appearance = next
    setSelected(next)
    try {
      localStorage.setItem(storageKey, next)
    } catch {
      // Keep the selection for this tab even when storage is unavailable.
    }
  }

  function toggle() {
    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setAppearance(isDark ? 'light' : 'dark')
      return
    }
    document.startViewTransition(() => {
      const currentIsDark = appearance === 'system' ? systemTheme.matches : appearance === 'dark'
      flushSync(() => setAppearance(currentIsDark ? 'light' : 'dark'))
    })
  }

  return <button type="button" role="switch" aria-label="Dark mode" aria-checked={isDark} className="theme-switch" onClick={toggle}>
    <span className="theme-switch-track" aria-hidden="true">
      {isDark
        ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></svg>
        : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M20.5 14.3A9 9 0 0 1 9.7 3.5a9 9 0 1 0 10.8 10.8Z" /></svg>}
    </span>
  </button>
}
