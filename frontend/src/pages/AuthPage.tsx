import { useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { ApiError } from '../lib/api'
import { safeReturnPath } from '../lib/safeReturn'
import { AuthLayout, Field, PasswordField } from './AuthLayout'

const content = {
  login: {
    title: 'Good to have you back.', lead: 'Sign in to continue to your workspace.', submit: 'Sign in',
    other: 'New to TalkBuddy?', otherLink: 'Create an account', otherPath: '/register',
    greeting: 'german',
  },
  register: {
    title: 'Create your account.', lead: 'Start translating with a private account.', submit: 'Create account',
    other: 'Already have an account?', otherLink: 'Sign in', otherPath: '/login',
    greeting: 'spanish',
  },
} as const

const invitePrefix = '#invite='
const unusableInvitation = 'This invitation doesn’t work. Use the email address it was made for, or ask for a new one.'

function registrationError(cause: unknown, code: string): string {
  if (cause instanceof ApiError && cause.status === 403 && cause.message === 'Invalid or expired invitation') {
    return code ? unusableInvitation : 'You need an invitation to create an account. Enter your invitation code.'
  }
  return cause instanceof Error ? cause.message : 'Could not continue. Please try again.'
}

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, login, register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const returnTo = safeReturnPath(location.state?.from)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [invitationCode, setInvitationCode] = useState(() => location.hash.startsWith(invitePrefix) ? location.hash.slice(invitePrefix.length) : '')
  const [busy, setBusy] = useState(false)
  const submissionInFlight = useRef(false)
  const [error, setError] = useState('')
  if (user) return <Navigate to={returnTo} replace />

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submissionInFlight.current) return
    const code = invitationCode.trim()
    // Real codes are longer; the server would answer a short one with a technical message.
    if (mode === 'register' && code && code.length < 20) { setError(unusableInvitation); return }
    submissionInFlight.current = true
    setBusy(true); setError('')
    try {
      if (mode === 'register') {
        await register(name.trim(), email.trim(), password, code || undefined)
        navigate('/login', { state: { registered: true, from: returnTo } })
      } else {
        await login(email.trim(), password)
        navigate(returnTo)
      }
    } catch (cause) {
      setError(registrationError(cause, code))
    } finally { submissionInFlight.current = false; setBusy(false) }
  }

  const registering = mode === 'register'
  const { title, lead, submit: submitLabel, other, otherLink, otherPath, greeting } = content[mode]
  return <AuthLayout title={title} lead={lead} greeting={greeting}>
    {!registering && location.state?.registered && <p role="status" className="auth-message auth-success">Account created. Sign in to begin.</p>}
    {!registering && location.state?.passwordChanged && <p role="status" className="auth-message auth-success">Password changed. Sign in with your new password.</p>}
    {error && <p role="alert" className="auth-message auth-error">{error}</p>}
    <form onSubmit={(event) => void submit(event)}>
      {registering && <Field id="auth-name" label="Your name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" minLength={2} maxLength={255} required disabled={busy} />}
      <Field id="auth-email" label="Email address" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required disabled={busy} placeholder="you@example.com" />
      {registering && <Field id="auth-invitation" label="Invitation code" hint="Use the email address your invitation was made for." value={invitationCode} onChange={(event) => setInvitationCode(event.target.value)} autoComplete="off" maxLength={128} disabled={busy} />}
      <PasswordField value={password} onChange={setPassword} fresh={registering} disabled={busy} />
      {!registering && <Link className="auth-forgot" to="/forgot-password" state={{ email }}>Forgot password?</Link>}
      <button type="submit" className="lp-button" disabled={busy} aria-busy={busy}>{busy ? 'Please wait...' : submitLabel}</button>
    </form>
    <p className="auth-other">{other} <Link to={otherPath} state={{ from: returnTo }} onClick={() => setError('')}>{otherLink}</Link></p>
  </AuthLayout>
}
