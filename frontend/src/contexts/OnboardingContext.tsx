import { createContext, useContext, useState, type ReactNode } from 'react'

const KEY = 'talkbuddy-onboarding-complete'
type OnboardingState = { open: boolean; start: () => void; finish: () => void }
const OnboardingContext = createContext<OnboardingState>({ open: false, start: () => {}, finish: () => {} })

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(() => {
    try { return window.localStorage.getItem(KEY) !== 'true' } catch { return true }
  })
  const finish = () => {
    try { window.localStorage.setItem(KEY, 'true') } catch { /* private browsing may block storage */ }
    setOpen(false)
  }
  return <OnboardingContext.Provider value={{ open, start: () => setOpen(true), finish }}>{children}</OnboardingContext.Provider>
}

export const useOnboarding = () => useContext(OnboardingContext)
