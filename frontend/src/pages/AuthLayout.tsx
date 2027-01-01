import { useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { Eye, EyeOff, Moon, Sun } from 'lucide-react'
import { useTheme } from '../contexts/ThemeContext'
import { SiteHeader } from './immersive/SiteChrome'
import './auth.css'

const greetings = {
  german: { language: 'German', code: 'de', original: 'Willkommen zurück.', translated: 'Welcome back.' },
  spanish: { language: 'Spanish', code: 'es', original: 'Mucho gusto.', translated: 'Nice to meet you.' },
} as const

function ThemeSwitch() {
  const { theme, setTheme } = useTheme()
  return <div className="auth-theme" role="group" aria-label="Colour theme">
    <button type="button" aria-label="Use light theme" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}><Sun size={17} aria-hidden="true" /><span>Light</span></button>
    <button type="button" aria-label="Use dark theme" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}><Moon size={17} aria-hidden="true" /><span>Dark</span></button>
  </div>
}

export function Field({ id, label, hint, ...input }: { id: string; label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return <div className="auth-field">
    <label htmlFor={id}>{label}</label>
    <input id={id} {...input} aria-describedby={hint ? `${id}-hint` : undefined} />
    {hint && <p id={`${id}-hint`}>{hint}</p>}
  </div>
}

/** `fresh` asks for a new password and explains its minimum length. */
export function PasswordField({ label = 'Password', value, onChange, fresh = false, disabled }: { label?: string; value: string; onChange: (value: string) => void; fresh?: boolean; disabled: boolean }) {
  const [shown, setShown] = useState(false)
  return <div className="auth-field">
    <label htmlFor="auth-password">{label}</label>
    <div className="auth-password">
      <input id="auth-password" type={shown ? 'text' : 'password'} value={value} onChange={(event) => onChange(event.target.value)} autoComplete={fresh ? 'new-password' : 'current-password'} minLength={fresh ? 12 : undefined} maxLength={128} required disabled={disabled} aria-describedby={fresh ? 'password-hint' : undefined} />
      <button type="button" onClick={() => setShown((value) => !value)} aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} disabled={disabled}>{shown ? <EyeOff size={19} /> : <Eye size={19} />}</button>
    </div>
    {fresh && <p id="password-hint">Use at least 12 characters.</p>}
  </div>
}

export function AuthLayout({ title, lead, greeting = 'german', children }: { title: string; lead: string; greeting?: keyof typeof greetings; children: ReactNode }) {
  const { language, code, original, translated } = greetings[greeting]
  return <div className="landing auth">
    <a className="lp-skip" href="#main-content">Skip to content</a>
    <SiteHeader page="auth" action={<ThemeSwitch />} />
    <main id="main-content" className="auth-main lp-wrap">
      <section className="auth-intro" aria-labelledby="auth-intro">
        <h2 id="auth-intro">Understand the conversation, wherever it happens.</h2>
        <div className="auth-captions" role="group" aria-label="Example captions">
          <div><small>{language}</small><p lang={code}>{original}</p></div>
          <div><small>English</small><p>{translated}</p></div>
        </div>
        <p>Your history stays off until you turn it on.</p>
      </section>
      <section className="auth-card" aria-labelledby="auth-title">
        <h1 id="auth-title">{title}</h1>
        <p className="auth-lead">{lead}</p>
        {children}
      </section>
    </main>
  </div>
}
