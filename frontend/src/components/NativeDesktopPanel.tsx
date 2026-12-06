import { useEffect, useState } from 'react'
import { AudioLines, Monitor, Pause, Play, Square } from 'lucide-react'
import { api } from '../lib/api'
import { LanguageSelect } from './LanguageSelect'
import { CustomSelect } from './ui/CustomSelect'
import { Button, Card, ErrorMessage, StatusIndicator } from './ui/Primitives'
import type { Language, Preferences } from '../lib/types'

type DesktopStatus = Awaited<ReturnType<typeof api.desktopStatus>>
const idle: DesktopStatus = { available: false, state: 'disconnected', source: null, target: null, capture_active: false }

export function NativeDesktopPanel({ preferences }: { preferences: Preferences | null }) {
  const [status, setStatus] = useState<DesktopStatus>(idle)
  const [source, setSource] = useState<'microphone' | 'system'>('system')
  const [target, setTarget] = useState<Language>(preferences?.target_language || 'hi')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    let inFlight = false
    const refresh = async () => {
      if (inFlight || document.hidden) return
      inFlight = true
      try {
        const value = await api.desktopStatus()
        if (active) { setStatus(value); setError('') }
      } catch {
        if (active) { setStatus(idle); setError('Could not check TalkBuddy Desktop. Check your backend connection.') }
      } finally { inFlight = false }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 3000)
    document.addEventListener('visibilitychange', refresh)
    return () => { active = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [])

  const send = async (action: 'start' | 'pause' | 'resume' | 'stop' | 'expand') => {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      await api.desktopCommand(action, action === 'start' ? source : undefined, action === 'start' ? target : undefined)
      setNotice(action === 'start' ? 'Request sent. Confirm audio capture in TalkBuddy Desktop.' : 'Request sent to TalkBuddy Desktop.')
      setStatus(await api.desktopStatus())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not reach TalkBuddy Desktop.')
    } finally { setBusy(false) }
  }

  const active = ['connecting', 'listening', 'processing', 'paused', 'stopping'].includes(status.state)
  return <section aria-label="Native Desktop Mode" className="space-y-4">
    <Card className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow">RECOMMENDED ON WINDOWS</p><h2 className="mt-1 text-xl font-semibold">Native Desktop Mode</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Capture your microphone or the selected Windows playback endpoint in TalkBuddy Desktop. The floating widget can stay visible over other apps. System audio may include sound from several applications and remains captions only.</p></div><StatusIndicator label={status.available ? `Desktop: ${status.state}` : 'Desktop unavailable'} tone={status.capture_active && status.state !== 'paused' ? 'success' : status.available ? 'neutral' : 'warning'} /></div>
      {!status.available ? <div className="rounded-lg border border-line bg-raised p-4 text-sm"><p className="font-medium">Launch TalkBuddy Desktop and sign in to the same account.</p><p className="mt-2 text-muted">From a local TalkBuddy checkout, run <code className="break-all">.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion</code>. If you have a reviewed portable Windows build, launch TalkBuddy.exe from its extracted folder. No public installer is available yet. This page will detect the signed-in companion while it is running.</p></div> : <>
        <div className="grid gap-3 sm:grid-cols-2"><CustomSelect id="native-source" label="Native audio source" value={source} onChange={(value) => setSource(value as 'microphone' | 'system')} disabled={active || busy} options={[{ value: 'system', label: 'Windows system audio' }, { value: 'microphone', label: 'Microphone' }]} /><LanguageSelect id="native-target" label="Translate to" value={target} onChange={(value) => setTarget(value as Language)} disabled={active || busy} /></div>
        <p className="text-xs text-muted">Actual desktop source: {status.source || 'Unavailable'} · Target: {status.target || 'Unavailable'} · Capture: {status.state === 'paused' ? 'paused' : status.capture_active ? 'active' : 'off'}. The desktop app will ask for your confirmation before starting capture.</p>
        <div className="flex flex-wrap gap-2"><Button type="button" onClick={() => void send('start')} disabled={busy || active}><AudioLines size={16} />Start native interpretation</Button><Button type="button" onClick={() => void send(status.state === 'paused' ? 'resume' : 'pause')} disabled={busy || !['listening', 'processing', 'paused'].includes(status.state)}>{status.state === 'paused' ? <Play size={16} /> : <Pause size={16} />}{status.state === 'paused' ? 'Resume' : 'Pause'}</Button><Button type="button" onClick={() => void send('stop')} disabled={busy || !active}><Square size={16} />Stop</Button><Button type="button" onClick={() => void send('expand')} disabled={busy}><Monitor size={16} />Expand captions</Button></div>
      </>}
      {notice && <p role="status" className="text-sm text-muted">{notice}</p>}
      {error && <ErrorMessage message={error} />}
    </Card>
    <p className="text-xs text-muted">Native status is reported by the signed-in desktop app. Audio and finalized captions stay in its existing translation pipeline; this website does not start browser tab sharing in Native Desktop Mode.</p>
  </section>
}
