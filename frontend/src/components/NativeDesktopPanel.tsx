import { useEffect, useRef, useState } from 'react'
import { AudioLines, Monitor, Pause, Play, Square } from 'lucide-react'
import { api } from '../lib/api'
import { launchDesktopHelper } from '../lib/desktopLaunch'
import { LanguageSelect } from './LanguageSelect'
import { CustomSelect } from './ui/CustomSelect'
import { Button, Card, ErrorMessage, StatusIndicator } from './ui/Primitives'
import type { Language, Preferences, SourceLanguage } from '../lib/types'

type DesktopStatus = Awaited<ReturnType<typeof api.desktopStatus>>
type Connection = 'disconnected' | 'connecting' | 'connected' | 'error'
const idle: DesktopStatus = { available: false, state: 'disconnected', source: null,
  source_language: null, target: null, capture_active: false }

export function NativeDesktopPanel({ preferences }: { preferences: Preferences | null }) {
  const [status, setStatus] = useState<DesktopStatus>(idle)
  const [connection, setConnection] = useState<Connection>('disconnected')
  const [source, setSource] = useState<'microphone' | 'system'>('system')
  const [sourceLanguage, setSourceLanguage] = useState<SourceLanguage>(preferences?.source_language || 'auto')
  const [target, setTarget] = useState<Language>(preferences?.target_language || 'hi')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pairingCode, setPairingCode] = useState('')
  const deadline = useRef(0)

  useEffect(() => {
    let mounted = true
    let pending = false
    const refresh = async () => {
      if (pending || document.hidden) return
      pending = true
      try {
        const value = await api.desktopStatus()
        if (!mounted) return
        setStatus(value)
        if (value.available) {
          deadline.current = 0
          setPairingCode('')
          setConnection('connected')
          setError('')
        } else if (deadline.current && Date.now() >= deadline.current) {
          deadline.current = 0
          setPairingCode('')
          setConnection('error')
          setError('The desktop helper did not connect. Check that it is installed and registered, then try again.')
        } else if (!deadline.current) {
          setConnection((previous) => previous === 'connected' ? 'disconnected' : previous)
        }
      } catch {
        if (mounted) {
          setStatus(idle)
          setConnection('error')
          setError('Could not check the desktop connection. Check your TalkBuddy backend.')
        }
      } finally { pending = false }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 3000)
    document.addEventListener('visibilitychange', refresh)
    return () => { mounted = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [])

  const connect = async () => {
    if (busy || connection === 'connecting') return
    setBusy(true); setError(''); setNotice(''); setPairingCode(''); setConnection('connecting')
    try {
      const { code, expires_in } = await api.desktopAuthorize()
      deadline.current = Date.now() + expires_in * 1000
      setPairingCode(code)
      launchDesktopHelper()
      setNotice('Approve the browser prompt, then paste this code into the small TalkBuddy Desktop pairing window. It expires in one minute.')
    } catch (cause) {
      deadline.current = 0
      setPairingCode('')
      setConnection('error')
      setError(cause instanceof Error ? cause.message : 'Could not launch the desktop helper.')
    } finally { setBusy(false) }
  }

  const send = async (action: 'start' | 'pause' | 'resume' | 'stop' | 'expand') => {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      await api.desktopCommand(action, action === 'start' ? source : undefined,
        action === 'start' ? target : undefined, action === 'start' ? sourceLanguage : undefined)
      setNotice(action === 'start' ? 'Request sent. Confirm audio capture in TalkBuddy Desktop.' : 'Request sent to TalkBuddy Desktop.')
      setStatus(await api.desktopStatus())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not reach TalkBuddy Desktop.')
    } finally { setBusy(false) }
  }

  const active = ['connecting', 'listening', 'processing', 'paused', 'stopping'].includes(status.state)
  const connected = connection === 'connected' && status.available
  return <section aria-label="Native Desktop Mode" className="space-y-4">
    <Card className="space-y-5 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow">RECOMMENDED ON WINDOWS</p><h2 className="mt-1 text-xl font-semibold">Native Desktop Mode</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Interpret microphone or Windows system audio with the floating widget. System audio may include several applications and remains captions only.</p></div><StatusIndicator label={connected ? `Connected · ${status.state}` : connection === 'connecting' ? 'Connecting' : connection === 'error' ? 'Connection error' : 'Disconnected'} tone={status.capture_active && status.state !== 'paused' ? 'success' : connected ? 'neutral' : 'warning'} /></div>
      {!connected ? <div className="space-y-3 rounded-xl border border-line bg-raised p-5">
        <div className="flex flex-wrap items-center gap-3"><Button type="button" variant="primary" onClick={() => void connect()} disabled={busy || connection === 'connecting'}><Monitor size={17} />{connection === 'connecting' ? 'Connecting…' : 'Connect Native Helper'}</Button><span className="text-sm text-muted">Uses your TalkBuddy account. No second sign-in.</span></div>
        {connection === 'connecting' && <p role="status" className="text-sm text-muted">Waiting for the helper. Approve the browser’s Open TalkBuddy prompt if shown.</p>}
        {pairingCode && <div className="rounded-lg border border-line bg-surface p-3"><p className="text-xs text-muted">One-time pairing code · expires in one minute</p><code aria-label="One-time pairing code" className="mt-1 block break-all text-sm text-main select-all">{pairingCode}</code><button type="button" className="mt-2 text-sm text-primary hover:underline" onClick={() => {
          if (!navigator.clipboard) { setNotice('Select the code above and copy it manually.'); return }
          void navigator.clipboard.writeText(pairingCode).catch(() => setNotice('Select the code above and copy it manually.'))
        }}>Copy code</button></div>}
        <details className="text-sm text-muted"><summary className="cursor-pointer font-medium text-main">Helper not installed or opening?</summary><div className="mt-2 space-y-2"><p>Install and register a reviewed TalkBuddy Desktop portable build, then try Connect again. No public installer is available yet.</p><p>Local development: from your TalkBuddy project folder, run <code className="break-all">.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion --register-protocol</code> once. Keep that checkout in place. If an older disconnected helper is open, quit it from the tray first.</p></div></details>
      </div> : <>
        <div className="grid gap-3 sm:grid-cols-3"><LanguageSelect id="native-source-language" label="Speak in" value={sourceLanguage} onChange={setSourceLanguage} allowAuto disabled={active || busy} /><LanguageSelect id="native-target" label="Translate to" value={target} onChange={(value) => setTarget(value as Language)} disabled={active || busy} /><CustomSelect id="native-source" label="Audio source" value={source} onChange={(value) => setSource(value as 'microphone' | 'system')} disabled={active || busy} options={[{ value: 'system', label: 'Windows system audio' }, { value: 'microphone', label: 'Microphone' }]} /></div>
        <p className="text-xs text-muted">Desktop: {status.source_language || 'Unknown'} → {status.target || 'Unknown'} · {status.source || 'No source'} · Capture {status.state === 'paused' ? 'paused' : status.capture_active ? 'active' : 'off'}. Capture requires confirmation in TalkBuddy Desktop.</p>
        <div className="flex flex-wrap gap-2"><Button type="button" variant="primary" onClick={() => void send('start')} disabled={busy || active}><AudioLines size={16} />Start Interpretation</Button><Button type="button" onClick={() => void send(status.state === 'paused' ? 'resume' : 'pause')} disabled={busy || !['listening', 'processing', 'paused'].includes(status.state)}>{status.state === 'paused' ? <Play size={16} /> : <Pause size={16} />}{status.state === 'paused' ? 'Resume' : 'Pause'}</Button><Button type="button" onClick={() => void send('stop')} disabled={busy || !active}><Square size={16} />Stop</Button><Button type="button" onClick={() => void send('expand')} disabled={busy}><Monitor size={16} />Expand captions</Button></div>
      </>}
      {notice && <p role="status" className="text-sm text-muted">{notice}</p>}
      {error && <ErrorMessage message={error} />}
    </Card>
    <p className="text-xs text-muted">Native status comes from the helper. Native Mode never opens Chrome tab sharing. Browser Tab Mode remains available above.</p>
  </section>
}
