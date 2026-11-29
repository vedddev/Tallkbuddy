import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, AudioLines, BookOpen, BookText, Clock3, Gauge, Languages, Mic2, Settings2, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeading } from '../components/PageHeading'
import { Button, Card, EmptyState, ErrorMessage, LoadingState, StatusIndicator } from '../components/ui/Primitives'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { api } from '../lib/api'
import { languageByCode } from '../lib/languageRegistry'
import type { Page, Preferences, TranslationSession } from '../lib/types'

const actions = [
  { title: 'Text Translator', description: 'Translate a written phrase.', to: '/translate', icon: Languages },
  { title: 'Microphone Interpretation', description: 'Interpret speech from your microphone.', to: '/microphone', icon: Mic2 },
  { title: 'Live Meeting', description: 'Listen to a browser tab you choose to share.', to: '/meeting', icon: AudioLines },
  { title: 'Meeting Intelligence', description: 'Summarize finalized meeting captions on request.', to: '/meeting-intelligence', icon: Sparkles },
  { title: 'Translation History', description: 'Review sessions you chose to save.', to: '/history', icon: BookOpen },
  { title: 'Personal Glossary', description: 'Manage preferred terminology.', to: '/glossary', icon: BookText },
  { title: 'Diagnostics', description: 'Inspect session timing and connection data.', to: '/diagnostics', icon: Gauge },
  { title: 'Settings', description: 'Set language, voice, appearance, and privacy preferences.', to: '/settings', icon: Settings2 },
] as const

function sessionDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export function OverviewPage() {
  const { user } = useAuth()
  const { preference: themePreference } = useTheme()
  const [preferences, setPreferences] = useState<Preferences | null>(null)
  const [preferencesError, setPreferencesError] = useState(false)
  const [history, setHistory] = useState<Page<TranslationSession> | null>(null)
  const [historyError, setHistoryError] = useState(false)
  const [apiReachable, setApiReachable] = useState<boolean | null>(null)
  const [retry, setRetry] = useState(0)
  const reload = useCallback(() => setRetry((value) => value + 1), [])

  useEffect(() => {
    let mounted = true
    setPreferences(null); setPreferencesError(false); setHistory(null); setHistoryError(false); setApiReachable(null)
    void api.preferences().then((value) => {
      if (!mounted) return
      setPreferences(value)
      if (value.save_history_enabled) void api.history(0, 5).then((page) => { if (mounted) setHistory(page) })
        .catch(() => { if (mounted) setHistoryError(true) })
    }).catch(() => { if (mounted) setPreferencesError(true) })
    void api.health().then((response) => { if (mounted) setApiReachable(response.status === 'ok') })
      .catch(() => { if (mounted) setApiReachable(false) })
    return () => { mounted = false }
  }, [retry])

  const greeting = user?.name?.trim().split(/\s+/)[0]
  const historyEnabled = preferences?.save_history_enabled === true

  return <div className="min-w-0 space-y-7">
    <PageHeading eyebrow="YOUR WORKSPACE" title={greeting ? `Welcome, ${greeting}` : 'Welcome to TalkBuddy'} description="Choose how you want to translate. Audio capture starts only when you request it." action={<StatusIndicator label={apiReachable === null ? 'Checking API' : apiReachable ? 'API reachable' : 'API unavailable'} tone={apiReachable === null ? 'neutral' : apiReachable ? 'success' : 'danger'} />} />
    <section className="grid min-w-0 gap-4 md:grid-cols-2" aria-label="Start interpreting">
      <Card className="flex min-w-0 flex-col p-5 sm:p-6"><span className="grid h-10 w-10 place-items-center rounded-lg bg-raised text-accent"><Mic2 size={20} aria-hidden="true" /></span><h2 className="mt-5 text-lg font-semibold">Microphone interpretation</h2><p className="mt-2 flex-1 text-sm leading-6 text-muted">Translate your speech into captions and local playback when a matching voice is available.</p><Link to="/microphone" className="btn-primary mt-5 self-start">Start Microphone <ArrowRight size={16} aria-hidden="true" /></Link></Card>
      <Card className="flex min-w-0 flex-col p-5 sm:p-6"><span className="grid h-10 w-10 place-items-center rounded-lg bg-raised text-accent"><AudioLines size={20} aria-hidden="true" /></span><h2 className="mt-5 text-lg font-semibold">Live meeting listener</h2><p className="mt-2 flex-1 text-sm leading-6 text-muted">Interpret speech from a browser tab you explicitly share with audio.</p><Link to="/meeting" className="btn-secondary mt-5 self-start">Start Meeting <ArrowRight size={16} aria-hidden="true" /></Link></Card>
    </section>
    <section aria-labelledby="quick-actions-title"><div className="mb-4 flex flex-wrap items-end justify-between gap-2"><div><p className="eyebrow">WORKSPACE</p><h2 id="quick-actions-title" className="mt-1 text-lg font-semibold">Quick actions</h2></div><p className="text-xs text-muted">Choose a tool. Nothing records automatically.</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{actions.map(({ title, description, to, icon: Icon }) => <Link key={title} to={to} className="panel group flex min-w-0 flex-col gap-3 p-4 transition-[background-color,border-color,transform] duration-150 hover:-translate-y-0.5 hover:border-accent hover:bg-raised"><Icon size={18} className="text-accent" aria-hidden="true" /><span className="text-sm font-semibold">{title}</span><span className="flex-1 text-xs leading-5 text-muted">{description}</span><span className="text-xs font-medium text-accent">Open <ArrowRight size={13} className="inline" aria-hidden="true" /></span></Link>)}</div></section>
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,.85fr)]">
      <Card className="min-w-0 overflow-hidden"><div className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-5 py-4"><div><h2 className="text-sm font-semibold">Recent saved sessions</h2><p className="mt-1 text-xs text-muted">Only sessions you chose to save can appear here.</p></div><Link to="/history" className="text-xs font-medium text-accent hover:underline">View history</Link></div>
        {preferencesError ? <div className="space-y-3 p-5"><ErrorMessage message="Preferences are unavailable, so recent history is hidden. Retry to load it." /><Button onClick={reload}>Retry</Button></div>
          : preferences === null ? <LoadingState label="Checking history preferences..." />
            : !historyEnabled ? <EmptyState title="History saving is off" description="Enable history saving in Settings and opt in for a session to see saved activity here." action={<Link className="btn-secondary" to="/settings">Open settings</Link>} />
              : historyError ? <div className="space-y-3 p-5"><ErrorMessage message="Could not load recent sessions. Check your connection and retry." /><Button onClick={reload}>Retry</Button></div>
                : history === null ? <LoadingState label="Loading recent sessions..." />
                  : history.items.length === 0 ? <EmptyState title="No saved sessions" description="Your opted-in translation sessions will appear here." />
                    : <ul className="divide-y divide-line">{history.items.map((session) => <li key={session.id}><Link to={`/history/${session.id}`} className="flex min-w-0 flex-wrap items-center gap-3 px-5 py-4 transition-colors duration-150 hover:bg-raised"><Clock3 size={17} className="shrink-0 text-muted" aria-hidden="true" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{session.title || 'Saved translation session'}</span><span className="mt-1 block text-xs text-muted">{session.source_language === 'auto' ? 'Auto-detect' : languageByCode(session.source_language).name} → {languageByCode(session.target_language).name}</span></span><time dateTime={session.started_at} className="text-xs text-muted">{sessionDate(session.started_at)}</time></Link></li>)}</ul>}
      </Card>
      <div className="min-w-0 space-y-4"><Card className="p-5"><h2 className="text-sm font-semibold">Your preferences</h2>{preferencesError ? <p className="mt-3 text-sm text-muted">Preferences are unavailable right now.</p> : preferences === null ? <LoadingState label="Loading preferences..." /> : <dl className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-3"><dt className="text-muted">Source language</dt><dd className="text-right font-medium">{preferences.source_language === 'auto' ? 'Auto-detect' : languageByCode(preferences.source_language).name}</dd></div><div className="flex justify-between gap-3"><dt className="text-muted">Target language</dt><dd className="text-right font-medium">{languageByCode(preferences.target_language).name}</dd></div><div className="flex justify-between gap-3"><dt className="text-muted">Appearance</dt><dd className="font-medium capitalize">{themePreference}</dd></div><div className="flex justify-between gap-3"><dt className="text-muted">History saving</dt><dd className="font-medium">{historyEnabled ? 'Enabled, opt-in per session' : 'Off'}</dd></div></dl>}<Link to="/settings" className="mt-5 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">Manage settings <ArrowRight size={13} aria-hidden="true" /></Link></Card>
        <Card className="p-5"><h2 className="text-sm font-semibold">Saved sessions</h2><p className="mt-2 text-2xl font-semibold">{historyEnabled && history ? history.total : 'Unavailable'}</p><p className="mt-1 text-xs leading-5 text-muted">{historyEnabled ? 'Total returned by your history API.' : 'History is off or could not be loaded.'}</p></Card>
      </div>
    </div>
    <Card className="p-5"><h2 className="text-sm font-semibold">Getting started</h2><p className="mt-1 text-xs text-muted">Pick a first step. These are suggestions, not completion claims.</p><div className="mt-4 flex flex-wrap gap-2"><Link to="/translate" className="btn-secondary">Translate text</Link><Link to="/microphone" className="btn-secondary">Try microphone</Link><Link to="/settings" className="btn-secondary">Choose languages</Link><Link to="/meeting" className="btn-secondary">Explore meeting listener</Link></div></Card>
    <p className="text-xs text-muted">API status checks application reachability only. It does not verify the database or AI providers.</p>
  </div>
}
