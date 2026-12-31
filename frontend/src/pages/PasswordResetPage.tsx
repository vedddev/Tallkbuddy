import { useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { api } from '../lib/api'
import { AuthLayout, Field, PasswordField } from './AuthLayout'

function useSubmit(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true); setError('')
    try { await action() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not continue. Please try again.') }
    finally { inFlight.current = false; setBusy(false) }
  }
  return { busy, error, submit }
}

const BackToSignIn = () => <p className="auth-other"><Link to="/login">Back to sign in</Link></p>

export function ForgotPasswordPage() {
  const location = useLocation()
  const [email, setEmail] = useState<string>(location.state?.email ?? '')
  const [sent, setSent] = useState(false)
  const { busy, error, submit } = useSubmit(async () => { await api.forgotPassword(email.trim()); setSent(true) })
  if (sent) return <AuthLayout title="Check your email." lead={`If ${email.trim()} has a TalkBuddy account, a reset link is on its way.`}>
    <p role="status" className="auth-message auth-success">The link works once and expires in 60 minutes. If you can't find the email, look in your spam folder.</p>
    <button type="button" className="lp-button auth-again" onClick={() => setSent(false)}>Use a different email</button>
    <BackToSignIn />
  </AuthLayout>
  return <AuthLayout title="Reset your password." lead="Enter your account's email address and we'll send you a link.">
    {error && <p role="alert" className="auth-message auth-error">{error}</p>}
    <form onSubmit={(event) => void submit(event)}>
      <Field id="auth-email" label="Email address" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required disabled={busy} placeholder="you@example.com" />
      <button type="submit" className="lp-button" disabled={busy} aria-busy={busy}>{busy ? 'Please wait...' : 'Send reset link'}</button>
    </form>
    <BackToSignIn />
  </AuthLayout>
}

export function ResetPasswordPage() {
  const { resetPassword } = useAuth()
  const navigate = useNavigate()
  const token = useLocation().hash.slice(1)
  const [password, setPassword] = useState('')
  const { busy, error, submit } = useSubmit(async () => {
    await resetPassword(token, password)
    navigate('/login', { replace: true, state: { passwordChanged: true } })
  })
  if (!token) return <AuthLayout title="This link is incomplete." lead="Open the link from your email again, or ask for a new one.">
    <p className="auth-other"><Link to="/forgot-password">Send a new link</Link></p>
  </AuthLayout>
  return <AuthLayout title="Choose a new password." lead="You'll be signed out everywhere, then sign in with the new one.">
    {error && <p role="alert" className="auth-message auth-error">{error}</p>}
    <form onSubmit={(event) => void submit(event)}>
      <PasswordField label="New password" value={password} onChange={setPassword} fresh disabled={busy} />
      <button type="submit" className="lp-button" disabled={busy} aria-busy={busy}>{busy ? 'Please wait...' : 'Change password'}</button>
    </form>
    <p className="auth-other">Link not working? <Link to="/forgot-password">Send a new link</Link></p>
  </AuthLayout>
}
