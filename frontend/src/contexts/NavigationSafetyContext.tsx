import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useBlocker } from 'react-router-dom'
import { Button, Dialog } from '../components/ui/Primitives'

const NavigationSafetyContext = createContext<(active: boolean) => void>(() => undefined)
const ReportSafetyContext = createContext<(unsaved: boolean) => void>(() => undefined)

/** Data-router navigation guard shared by microphone, tab, and legacy workspaces. */
export function NavigationSafetyProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(false)
  const [unsavedReport, setUnsavedReport] = useState(false)
  const registerActive = useCallback((value: boolean) => setActive(value), [])
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    (active || unsavedReport) && currentLocation.pathname !== nextLocation.pathname)

  useEffect(() => {
    if (!active && !unsavedReport) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active, unsavedReport])

  return <NavigationSafetyContext.Provider value={registerActive}><ReportSafetyContext.Provider value={setUnsavedReport}>
    {children}
    <Dialog open={blocker.state === 'blocked'} title={active ? 'End interpretation and leave?' : 'Discard unsaved meeting report?'} onClose={() => blocker.reset?.()}
      actions={<><Button onClick={() => blocker.reset?.()}>{active ? 'Keep interpreting' : 'Keep report'}</Button><Button variant="primary" onClick={() => blocker.proceed?.()}>{active ? 'End session and leave' : 'Discard report and leave'}</Button></>}>
      {active ? 'Leaving stops audio capture, closes the translation connection, and clears in-memory captions and meeting reports. Unsaved content cannot be recovered.' : 'Meeting reports and answers stay in this page only. Export the report before leaving if you want to keep it.'}
    </Dialog>
  </ReportSafetyContext.Provider></NavigationSafetyContext.Provider>
}

export function useNavigationSafety() {
  return useContext(NavigationSafetyContext)
}

export function useUnsavedReportSafety() { return useContext(ReportSafetyContext) }
