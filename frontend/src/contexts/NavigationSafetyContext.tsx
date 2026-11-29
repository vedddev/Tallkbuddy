import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useBlocker } from 'react-router-dom'
import { Button, Dialog } from '../components/ui/Primitives'

const NavigationSafetyContext = createContext<(active: boolean) => void>(() => undefined)

/** Data-router navigation guard shared by microphone, tab, and legacy workspaces. */
export function NavigationSafetyProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(false)
  const registerActive = useCallback((value: boolean) => setActive(value), [])
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    active && currentLocation.pathname !== nextLocation.pathname)

  useEffect(() => {
    if (!active) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])

  return <NavigationSafetyContext.Provider value={registerActive}>
    {children}
    <Dialog open={blocker.state === 'blocked'} title="End interpretation and leave?" onClose={() => blocker.reset?.()}
      actions={<><Button onClick={() => blocker.reset?.()}>Keep interpreting</Button><Button variant="primary" onClick={() => blocker.proceed?.()}>End session and leave</Button></>}>
      Leaving stops audio capture, closes the translation connection, and clears in-memory captions and meeting reports. Unsaved content cannot be recovered.
    </Dialog>
  </NavigationSafetyContext.Provider>
}

export function useNavigationSafety() {
  return useContext(NavigationSafetyContext)
}
