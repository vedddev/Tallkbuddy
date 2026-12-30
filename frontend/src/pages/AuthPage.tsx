import { useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { Eye, EyeOff, Moon, Sun } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { safeReturnPath } from '../lib/safeReturn'
import { SiteHeader } from './immersive/SiteChrome'
import './auth.css'

const content = {
  login: {
    title: 'Good to have you back.', lead: 'Sign in to continue to your workspace.', submit: 'Sign in',
    other: 'New to TalkBuddy?', otherLink: 'Create an account', otherPath: '/register',
    greeting: { language: 'German', code: 'de', original: 'Willkommen zurück.', translated: 'Welcome back.' },
  },
  register: {
    title: 'Create your account.', lead: 'Start translating with a private account.', submit: 'Create account',
    other: 'Already have an account?', otherLink: 'Sign in', otherPath: '/login',
    greeting: { language: 'Spanish', code: 'es', original: 'Mucho gusto.', translated: 'Nice to meet you.' },
  },
} as const

function ThemeSwitch() {
  const { theme, setTheme } = useTheme()
  return <div className="auth-theme" role="group" aria-label="Colour theme">
    <button type="button" aria-label="Use light theme" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}><Sun size={17} aria-hidden="true" /><span>Light</span></button>
    <button type="button" aria-label="Use dark theme" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}><Moon size={17} aria-hidden="true" /><span>Dark</span></button>
  </div>
}

function Field({ id, label, ...input }: { id: string; label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return <div className="auth-field"><label htmlFor={id}>{label}</label><input id={id} {...input} /></div>
}

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, login, register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const returnTo = safeReturnPath(location.state?.from)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [invitationCode, setInvitationCode] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const submissionInFlight = useRef(false)
  const [error, setError] = useState('')
  if (user) return <Navigate to={returnTo} replace />

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submissionInFlight.current) return
    submissionInFlight.current = true
    setBusy(true); setError('')
    try {
      if (mode === 'register') {
        await register(name.trim(), email.trim(), password, invitationCode.trim() || undefined)
        navigate('/login', { state: { registered: true, from: returnTo } })
      } else {
        await login(email.trim(), password)
        navigate(returnTo)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not continue. Please try again.')
    } finally { submissionInFlight.current = false; setBusy(false) }
  }

  const registering = mode === 'register'
  const { title, lead, submit: submitLabel, other, otherLink, otherPath, greeting } = content[mode]
  return <div className="landing auth">
    <a className="lp-skip" href="#main-content">Skip to content</a>
    <SiteHeader page="auth" action={<ThemeSwitch />} />
    <main id="main-content" className="auth-main lp-wrap">
      <section className="auth-intro" aria-labelledby="auth-intro">
        <h2 id="auth-intro">Understand the conversation, wherever it happens.</h2>
        <div className="auth-captions" role="group" aria-label="Example captions">
          <div><small>{greeting.language}</small><p lang={greeting.code}>{greeting.original}</p></div>
          <div><small>English</small><p>{greeting.translated}</p></div>
        </div>
        <p>Your history stays off until you turn it on.</p>
      </section>
      <section className="auth-card" aria-labelledby="auth-title">
        <h1 id="auth-title">{title}</h1>
        <p className="auth-lead">{lead}</p>
        {!registering && location.state?.registered && <p role="status" className="auth-message auth-success">Account created. Sign in to begin.</p>}
        {error && <p role="alert" className="auth-message auth-error">{error}</p>}
        <form onSubmit={(event) => void submit(event)}>
          {registering && <Field id="auth-name" label="Your name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" minLength={2} maxLength={255} required disabled={busy} />}
          <Field id="auth-email" label="Email address" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required disabled={busy} placeholder="you@example.com" />
          {registering && <Field id="auth-invitation" label="Private beta invitation code (if required)" value={invitationCode} onChange={(event) => setInvitationCode(event.target.value)} autoComplete="off" maxLength={128} disabled={busy} />}
          <div className="auth-field">
            <label htmlFor="auth-password">Password</label>
            <div className="auth-password">
              <input id="auth-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={registering ? 'new-password' : 'current-password'} minLength={registering ? 12 : undefined} maxLength={128} required disabled={busy} aria-describedby={registering ? 'password-hint' : undefined} />
              <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} disabled={busy}>{showPassword ? <EyeOff size={19} /> : <Eye size={19} />}</button>
            </div>
            {registering && <p id="password-hint">Use at least 12 characters.</p>}
          </div>
          <button type="submit" className="lp-button" disabled={busy} aria-busy={busy}>{busy ? 'Please wait...' : submitLabel}</button>
        </form>
        <p className="auth-other">{other} <Link to={otherPath} state={{ from: returnTo }} onClick={() => setError('')}>{otherLink}</Link></p>
      </section>
    </main>
  </div>
}
