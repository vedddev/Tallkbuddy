import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'

export type ThemePreference = 'dark' | 'light' | 'system'
type ResolvedTheme = 'dark' | 'light'
const THEME_KEY = 'talkbuddy-theme'
const QUERY = '(prefers-color-scheme: dark)'

function storedPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    return saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'dark'
  } catch { return 'dark' }
}

function systemTheme(): ResolvedTheme {
  const query = window.matchMedia?.(QUERY)
  return query ? (query.matches ? 'dark' : 'light') : 'dark'
}

const ThemeContext = createContext<{
  theme: ResolvedTheme
  preference: ThemePreference
  setTheme: (preference: ThemePreference) => void
  toggle: () => void
} | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(storedPreference)
  const [system, setSystem] = useState<ResolvedTheme>(systemTheme)
  const theme = preference === 'system' ? system : preference

  useEffect(() => {
    const query = window.matchMedia?.(QUERY)
    if (!query) return
    const update = () => setSystem(query.matches ? 'dark' : 'light')
    query.addEventListener?.('change', update)
    return () => query.removeEventListener?.('change', update)
  }, [])

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem(THEME_KEY, preference) } catch { /* storage may be unavailable */ }
  }, [theme, preference])

  return <ThemeContext.Provider value={{
    theme, preference, setTheme: setPreference,
    toggle: () => setPreference(theme === 'light' ? 'dark' : 'light'),
  }}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('ThemeProvider is required')
  return context
}
