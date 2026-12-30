import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { ArrowRight, BadgeCheck, BookText, CalendarDays, Camera, Clock3, History, Languages, LogOut, Mail, Mic2, Moon, Settings2, Sun, UserRound, Volume2, type LucideIcon } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { Button, Card, ErrorMessage } from '../components/ui/Primitives'
import { useAuth } from '../contexts/AuthContext'
import { useProfilePicture } from '../contexts/ProfilePictureContext'
import { useTheme } from '../contexts/ThemeContext'
import { api } from '../lib/api'
import { languageByCode } from '../lib/languageRegistry'
import type { Page, Preferences, SourceLanguage, TranslationSession } from '../lib/types'

const languageName = (code: SourceLanguage) => code === 'auto' ? 'Any language' : languageByCode(code).name
const day = (value: string, options: Intl.DateTimeFormatOptions) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : new Intl.DateTimeFormat(undefined, options).format(date)
}

function Detail({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return <div className="flex min-w-0 items-center gap-3.5 py-3.5">
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-raised text-accent" aria-hidden="true"><Icon size={18} /></span>
    <div className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="break-words text-sm font-semibold">{children}</dd></div>
  </div>
}

/** `undefined` while loading, `null` when the request failed. */
function Stat({ icon: Icon, label, value, to }: { icon: LucideIcon; label: string; value: string | number | null | undefined; to: string }) {
  return <Link to={to} className="panel group flex min-w-0 items-center gap-4 p-5 transition-colors duration-150 hover:border-accent">
    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-raised text-accent" aria-hidden="true"><Icon size={21} /></span>
    <span className="min-w-0 flex-1"><span className="block text-xl font-semibold tracking-tight">{value === undefined ? 'Loading…' : value ?? 'Unavailable'}</span><span className="block text-xs text-muted">{label}</span></span>
    <ArrowRight size={17} className="shrink-0 text-muted transition-colors duration-150 group-hover:text-accent" aria-hidden="true" />
  </Link>
}

export function ProfilePage() {
  const { user, logout } = useAuth()
  const { theme, preference } = useTheme()
  const { picture, change, remove } = useProfilePicture()
  const chooser = useRef<HTMLInputElement>(null)
  const [savingPicture, setSavingPicture] = useState(false)
  const [pictureError, setPictureError] = useState('')
  const navigate = useNavigate()
  const [settings, setSettings] = useState<Preferences | null>()
  const [sessions, setSessions] = useState<Page<TranslationSession> | null>()
  const [terms, setTerms] = useState<number | null>()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')

  useEffect(() => {
    let active = true
    const load = <T,>(request: Promise<T>, done: (value: T | null) => void) => void request.then((value) => { if (active) done(value) }).catch(() => { if (active) done(null) })
    load(api.preferences(), setSettings)
    load(api.history(0, 3), setSessions)
    load(api.glossary(0, 1).then((page) => page.total), setTerms)
    return () => { active = false }
  }, [])

  const updatePicture = async (action: () => Promise<void>) => {
    setSavingPicture(true); setPictureError('')
    try { await action() }
    catch (cause) { setPictureError(cause instanceof Error ? cause.message : 'The picture could not be saved. Please retry.') }
    finally { setSavingPicture(false) }
  }
  const choosePicture = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = '' // lets the same file be chosen again
    if (file) void updatePicture(() => change(file))
  }

  const signOut = async () => {
    setSigningOut(true); setSignOutError('')
    try { await logout(); navigate('/') }
    catch { setSignOutError('Could not sign out. Please retry.'); setSigningOut(false) }
  }

  const pair = settings && `${languageName(settings.source_language)} to ${languageName(settings.target_language)}`
  return <div className="min-w-0 space-y-4">
    <Card className="overflow-hidden">
      <div className="profile-cover" aria-hidden="true"><svg viewBox="0 0 600 120" preserveAspectRatio="xMidYMid slice" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round">{[18, 34, 52, 26, 64, 88, 46, 72, 30, 58, 96, 70, 38, 80, 54, 24, 66, 44, 90, 60, 32, 50, 74, 40, 20].map((height, index) => <path key={index} d={`M${24 + index * 23} ${60 - height * 0.36}v${height * 0.72}`} />)}</svg></div>
      <div className="flex min-w-0 flex-col gap-5 px-5 pb-6 sm:px-7 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row">
          <div className="relative -mt-[3.75rem] w-fit shrink-0 self-start"><Avatar className="profile-avatar" /><input ref={chooser} type="file" accept="image/*" aria-label="Profile photo file" className="hidden" onChange={choosePicture} /><button type="button" className="btn-secondary profile-camera" disabled={savingPicture} aria-busy={savingPicture} aria-label={picture ? 'Change photo' : 'Add photo'} title={picture ? 'Change photo' : 'Add photo'} onClick={() => chooser.current?.click()}><Camera size={18} aria-hidden="true" /></button></div>
          <div className="min-w-0 sm:pt-4"><h1 className="page-title break-words">{user?.name || 'Your profile'}</h1><p className="mt-1.5 break-all text-base text-muted">{user?.email}</p>{picture && <button type="button" className="mt-1 text-sm font-semibold text-[var(--color-danger)] hover:underline" disabled={savingPicture} onClick={() => void updatePicture(remove)}>Remove photo</button>}</div>
        </div>
        <div className="flex flex-wrap gap-2.5"><Link to="/settings" className="btn-primary"><Settings2 size={16} aria-hidden="true" />Edit preferences</Link><Button onClick={() => void signOut()} busy={signingOut}><LogOut size={16} aria-hidden="true" />Sign out</Button></div>
      </div>
    </Card>
    {pictureError && <ErrorMessage message={pictureError} />}
    {signOutError && <ErrorMessage message={signOutError} />}

    <div className="grid min-w-0 gap-4 lg:grid-cols-3">
      <Stat icon={History} label="Saved sessions" value={sessions && sessions.total} to="/history" />
      <Stat icon={BookText} label="Glossary terms" value={terms} to="/glossary" />
      <Stat icon={Languages} label="Default translation" value={pair} to="/settings" />
    </div>

    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      <Card className="min-w-0 p-5 sm:p-6"><h2 className="text-lg font-semibold">Account</h2>
        <dl className="mt-2 divide-y divide-line">
          <Detail icon={UserRound} label="Name">{user?.name || 'Unavailable'}</Detail>
          <Detail icon={Mail} label="Email address">{user?.email || 'Unavailable'}</Detail>
          <Detail icon={BadgeCheck} label="Email status">{user?.email_verified ? 'Verified' : 'Not verified'}</Detail>
          {user?.created_at && <Detail icon={CalendarDays} label="Member since">{day(user.created_at, { dateStyle: 'long' })}</Detail>}
        </dl>
      </Card>
      <Card className="min-w-0 p-5 sm:p-6"><h2 className="text-lg font-semibold">Preferences</h2>
        {settings === null ? <div className="mt-4"><ErrorMessage message="Preferences could not be loaded. Refresh the page to try again." /></div> : <dl className="mt-2 divide-y divide-line">
          <Detail icon={Mic2} label="You speak">{settings ? languageName(settings.source_language) : 'Loading…'}</Detail>
          <Detail icon={Volume2} label="Speech speed">{settings ? `${settings.speech_rate.toFixed(1)}×` : 'Loading…'}</Detail>
          <Detail icon={History} label="Saved history">{settings ? settings.save_history_enabled ? 'Allowed. You still choose for each session.' : 'Off' : 'Loading…'}</Detail>
          <Detail icon={theme === 'dark' ? Moon : Sun} label="Theme">{preference === 'system' ? 'Same as your computer' : preference === 'dark' ? 'Dark' : 'Light'}</Detail>
        </dl>}
      </Card>
    </div>

    <Card className="min-w-0 overflow-hidden"><div className="flex items-center justify-between gap-3 px-5 pt-5 sm:px-6"><h2 className="text-lg font-semibold">Recent sessions</h2>{Boolean(sessions?.total) && <Link to="/history" className="text-sm font-semibold text-accent hover:underline">See all</Link>}</div>
      {sessions?.items.length ? <ul className="mt-3 divide-y divide-line border-t border-line">{sessions.items.map((session) => <li key={session.id}><Link to={`/history/${session.id}`} className="flex min-w-0 flex-wrap items-center gap-3 px-5 py-4 transition-colors duration-150 hover:bg-raised sm:px-6"><Clock3 size={17} className="shrink-0 text-muted" aria-hidden="true" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{session.title || 'Saved translation session'}</span><span className="block text-xs text-muted">{languageName(session.source_language)} to {languageName(session.target_language)}</span></span><time dateTime={session.started_at} className="text-xs text-muted">{day(session.started_at, { dateStyle: 'medium' })}</time></Link></li>)}</ul>
        : <p className="px-5 pb-6 pt-2 text-sm text-muted sm:px-6">{sessions === undefined ? 'Loading…' : sessions === null ? 'Sessions could not be loaded. Refresh the page to try again.' : 'Sessions you choose to save will appear here.'}</p>}
    </Card>
  </div>
}
