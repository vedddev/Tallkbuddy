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
  const [remaining, setRemaining] = useState(0)
  const deadline = useRef(0)
  const authorizeController = useRef<AbortController | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    let mounted = true
    mountedRef.current = true
    let pending = false
    let connectedNow = false
    let idleTicks = 0
    const refresh = async () => {
      if (pending || (document.hidden && !deadline.current)) return
      pending = true
      const controller = new AbortController()
      const timeout = window.setTimeout(() => controller.abort(), 7000)
      try {
        const value = await api.desktopStatus(controller.signal)
        if (!mounted) return
        setStatus(value)
        connectedNow = value.available
        if (value.available) {
          deadline.current = 0
          setPairingCode('')
          setRemaining(0)
          setConnection('connected')
          setError('')
        } else if (deadline.current && Date.now() >= deadline.current) {
          deadline.current = 0
          setPairingCode('')
          setRemaining(0)
          setConnection('error')
          setError('The pairing code expired before the helper connected. Generate a new code and try again.')
        } else if (!deadline.current) {
          setConnection((previous) => previous === 'connected' ? 'disconnected' : previous)
        }
      } catch {
        if (mounted) {
          setStatus(idle)
          setConnection('error')
          setError('Could not check the desktop connection. Check your TalkBuddy backend.')
        }
      } finally { pending = false; window.clearTimeout(timeout) }
    }
    void refresh()
    const timer = window.setInterval(() => {
      if (deadline.current || connectedNow || ++idleTicks % 3 === 0) void refresh()
    }, 3000)
    const countdown = window.setInterval(() => {
      if (!mounted || !deadline.current) return
      const seconds = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))
      setRemaining(seconds)
      if (seconds === 0) {
        deadline.current = 0
        setPairingCode('')
        setConnection((previous) => previous === 'connecting' ? 'error' : previous)
        setError('The pairing code expired. Generate a new code and try again.')
      }
    }, 1000)
    document.addEventListener('visibilitychange', refresh)
    return () => { mounted = false; mountedRef.current = false; authorizeController.current?.abort(); window.clearInterval(timer); window.clearInterval(countdown); document.removeEventListener('visibilitychange', refresh) }
  }, [])

  const connect = async () => {
    if (busy) return
    deadline.current = 0
    const controller = new AbortController()
    authorizeController.current = controller
    const timeout = window.setTimeout(() => controller.abort(), 10000)
    setBusy(true); setError(''); setNotice(''); setPairingCode(''); setConnection('connecting')
    try {
      const { code, expires_in } = await api.desktopAuthorize(controller.signal)
      if (controller.signal.aborted) throw new DOMException('Request timed out', 'AbortError')
      deadline.current = Date.now() + expires_in * 1000
      setRemaining(expires_in)
      setPairingCode(code)
      setNotice('Copy this code first, then open the native helper and paste it into the pairing window.')
    } catch (cause) {
      if (!mountedRef.current) return
      deadline.current = 0
      setPairingCode('')
      setConnection('error')
      setError(controller.signal.aborted ? 'The connection request timed out. Check the backend and try again.' : cause instanceof Error ? cause.message : 'Could not create a pairing code.')
    } finally {
      window.clearTimeout(timeout)
      if (authorizeController.current === controller) authorizeController.current = null
      if (mountedRef.current) setBusy(false)
    }
  }

  const openHelper = () => {
    if (!pairingCode || !deadline.current || Date.now() >= deadline.current) return
    try {
      launchDesktopHelper()
      setNotice('Approve the browser prompt if shown, then paste the code into TalkBuddy Desktop.')
    } catch {
      setConnection('error')
      setError('The native helper could not be opened. Check its installation, then try again.')
    }
  }

  const cancelPairing = () => {
    deadline.current = 0
    setPairingCode('')
    setRemaining(0)
    setConnection('disconnected')
    setNotice('Pairing cancelled on this page. The unused code expires automatically.')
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
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="page-title">Native Desktop Mode</h1><p className="mt-1 text-sm font-medium text-accent">Recommended on Windows</p><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Interpret microphone or Windows system audio with the floating widget. System audio may include several applications and remains captions only.</p></div><StatusIndicator label={connected ? `Connected · ${status.state}` : connection === 'connecting' ? 'Connecting' : connection === 'error' ? 'Connection error' : 'Disconnected'} tone={status.capture_active && status.state !== 'paused' ? 'success' : connected ? 'neutral' : 'warning'} /></div>
      {!connected ? <div className="native-connection-state space-y-3 rounded-xl border border-line bg-raised p-5" data-connection={connection}>
        <div className="flex flex-wrap items-center gap-3"><Button type="button" variant="primary" onClick={() => void connect()} disabled={busy}><Monitor size={17} />{pairingCode ? 'Generate new code' : 'Connect Native Helper'}</Button><span className="text-sm text-muted">Uses your TalkBuddy account. No second sign-in.</span></div>
        {connection === 'connecting' && <p role="status" className="text-sm text-muted">Waiting for verified helper authentication. Code expires in {remaining} seconds.</p>}
        {pairingCode && <div className="rounded-lg border border-line bg-surface p-3"><p className="text-xs text-muted">One-time pairing code · {remaining} seconds left</p><code aria-label="One-time pairing code" className="mt-1 block break-all text-sm text-foreground select-all">{pairingCode}</code><div className="mt-3 flex flex-wrap gap-3"><button type="button" className="text-sm text-accent hover:underline" onClick={() => {
          if (!navigator.clipboard) { setNotice('Select the code above and copy it manually.'); return }
          void navigator.clipboard.writeText(pairingCode).then(() => setNotice('Code copied. Open the helper and paste it into the pairing window.')).catch(() => setNotice('Select the code above and copy it manually.'))
        }}>Copy Code</button><button type="button" className="text-sm text-accent hover:underline" onClick={openHelper}>Open Native Helper</button><button type="button" className="text-sm text-muted hover:underline" onClick={cancelPairing}>Cancel pairing</button></div></div>}
        <details className="text-sm text-muted"><summary className="cursor-pointer font-medium text-foreground">Helper not installed or opening?</summary><div className="mt-2 space-y-2"><p>Install and register a reviewed TalkBuddy Desktop portable build, then generate a new code. No public installer is available yet.</p><p>Local development: from your TalkBuddy project folder, run <code className="break-all">.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion --register-protocol</code>. Run it again after this update so Windows uses the windowed launcher. Keep that checkout in place. A running helper will receive the pairing prompt.</p></div></details>
      </div> : <>
        <div className="grid gap-3 sm:grid-cols-3"><LanguageSelect id="native-source-language" label="Speak in" value={sourceLanguage} onChange={setSourceLanguage} allowAuto disabled={active || busy} /><LanguageSelect id="native-target" label="Translate to" value={target} onChange={(value) => setTarget(value as Language)} disabled={active || busy} /><CustomSelect id="native-source" label="Audio source" value={source} onChange={(value) => setSource(value as 'microphone' | 'system')} disabled={active || busy} options={[{ value: 'system', label: 'Windows system audio' }, { value: 'microphone', label: 'Microphone' }]} /></div>
        <p className="text-xs text-muted">Desktop: {status.source_language || 'Unknown'} → {status.target || 'Unknown'} · {status.source || 'No source'} · Capture {status.state === 'paused' ? 'paused' : status.capture_active ? 'active' : 'off'}. Capture requires confirmation in TalkBuddy Desktop.</p>
        <div className="flex flex-wrap gap-2"><Button type="button" variant="primary" onClick={() => void send('start')} disabled={busy || active}><AudioLines size={16} />Start Interpretation</Button><Button type="button" onClick={() => void send(status.state === 'paused' ? 'resume' : 'pause')} disabled={busy || !['listening', 'processing', 'paused'].includes(status.state)}>{status.state === 'paused' ? <Play size={16} /> : <Pause size={16} />}{status.state === 'paused' ? 'Resume' : 'Pause'}</Button><Button type="button" variant="stop" onClick={() => void send('stop')} disabled={busy || !active}><Square size={16} />Stop</Button><Button type="button" onClick={() => void send('expand')} disabled={busy}><Monitor size={16} />Expand captions</Button></div>
      </>}
      {notice && <p role="status" className="text-sm text-muted">{notice}</p>}
      {error && <ErrorMessage message={error} />}
    </Card>
    <p className="text-xs text-muted">Native status comes from the helper. Native Mode never opens Chrome tab sharing. System audio uses captions only. Browser voices are available in Browser Tab Mode when a compatible voice is installed; native spoken playback requires optional server speech.</p>
  </section>
}
