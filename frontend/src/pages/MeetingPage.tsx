import { useCallback, useEffect, useState } from 'react'
import { MeetingInterpreter } from '../components/MeetingInterpreter'
import { NativeDesktopPanel } from '../components/NativeDesktopPanel'
import { ErrorMessage, LoadingState } from '../components/ui/Primitives'
import { api } from '../lib/api'
import { useNavigationSafety } from '../contexts/NavigationSafetyContext'
import type { Preferences } from '../lib/types'

export function MeetingPage({ mode = 'meeting' }: { mode?: 'meeting' | 'microphone' }) {
  const registerActive = useNavigationSafety()
  const [preferences, setPreferences] = useState<Preferences | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [captureMode, setCaptureMode] = useState<'native' | 'browser'>('native')
  const [browserActive, setBrowserActive] = useState(false)
  const onBrowserActiveChange = useCallback((active: boolean) => {
    setBrowserActive(active)
    registerActive(active)
  }, [registerActive])
  const switchMode = (next: 'native' | 'browser') => {
    if (next === captureMode) return
    if (browserActive && !window.confirm('Switching modes will stop browser capture and clear the current live session. Continue?')) return
    setCaptureMode(next)
  }
  useEffect(() => {
    let mounted = true
    api.preferences().then((value) => { if (mounted) setPreferences(value) })
      .catch(() => { if (mounted) setError('Could not load your saved preferences. You can still interpret without saving history.') })
      .finally(() => { if (mounted) setLoading(false) })
    return () => { mounted = false }
  }, [])
  return <div className="min-w-0 space-y-4">
    {error && <ErrorMessage message={error} />}
    {mode === 'meeting' && <div role="group" aria-label="Capture mode" className="flex flex-wrap gap-2"><button type="button" className={captureMode === 'native' ? 'btn-primary' : 'btn-secondary'} aria-pressed={captureMode === 'native'} onClick={() => switchMode('native')}>Native Desktop Mode · Recommended</button><button type="button" className={captureMode === 'browser' ? 'btn-primary' : 'btn-secondary'} aria-pressed={captureMode === 'browser'} onClick={() => switchMode('browser')}>Browser Tab Mode · Fallback</button></div>}
    {loading ? <LoadingState label="Loading audio settings…" /> : mode === 'meeting' && captureMode === 'native'
      ? <NativeDesktopPanel preferences={preferences} />
      : <MeetingInterpreter key={mode} mode={mode} preferences={preferences} microphoneActive={false} onActiveChange={onBrowserActiveChange} />}
  </div>
}
