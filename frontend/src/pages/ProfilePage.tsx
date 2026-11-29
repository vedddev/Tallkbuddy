import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeading } from '../components/PageHeading'
import { Card, ErrorMessage, LoadingState } from '../components/ui/Primitives'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { api } from '../lib/api'
import { languageByCode } from '../lib/languageRegistry'
import type { Preferences } from '../lib/types'

export function ProfilePage() {
  const { user } = useAuth()
  const { preference } = useTheme()
  const [settings, setSettings] = useState<Preferences | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { let active = true; void api.preferences().then((value) => { if (active) setSettings(value) }).catch(() => { if (active) setError('Preferences could not be loaded. Try Settings again later.') }); return () => { active = false } }, [])
  return <div className="min-w-0 space-y-5"><PageHeading eyebrow="ACCOUNT" title="Your profile" description="Account details and preferences from your signed-in session." />
    <div className="grid min-w-0 gap-4 lg:grid-cols-2"><Card className="min-w-0 p-5"><h2 className="text-sm font-semibold">Account</h2><dl className="mt-4 space-y-4 text-sm"><div><dt className="text-muted">Display name</dt><dd className="mt-1 break-words font-medium">{user?.name || 'Unavailable'}</dd></div><div><dt className="text-muted">Email address</dt><dd className="mt-1 break-all font-medium">{user?.email || 'Unavailable'}</dd></div><div><dt className="text-muted">Email verified</dt><dd className="mt-1 font-medium">{user?.email_verified ? 'Yes' : 'No'}</dd></div>{user?.created_at && <div><dt className="text-muted">Member since</dt><dd className="mt-1 font-medium">{new Date(user.created_at).toLocaleDateString()}</dd></div>}</dl><p className="mt-5 text-xs text-muted">Account details are read-only in the current API.</p></Card>
      <Card className="min-w-0 p-5"><h2 className="text-sm font-semibold">Preferences</h2>{error && <div className="mt-4"><ErrorMessage message={error} /></div>}{!settings && !error ? <LoadingState label="Loading preferences…" /> : settings && <dl className="mt-4 space-y-4 text-sm"><div><dt className="text-muted">Source language</dt><dd className="mt-1 font-medium">{settings.source_language === 'auto' ? 'Auto-detect' : languageByCode(settings.source_language).name}</dd></div><div><dt className="text-muted">Target language</dt><dd className="mt-1 font-medium">{languageByCode(settings.target_language).name}</dd></div><div><dt className="text-muted">History saving</dt><dd className="mt-1 font-medium">{settings.save_history_enabled ? 'Allowed; session opt-in still required' : 'Off'}</dd></div></dl>}<p className="mt-4 text-sm">Theme: <span className="capitalize">{preference}</span></p><Link to="/settings" className="btn-secondary mt-5">Manage preferences</Link></Card></div>
  </div>
}
