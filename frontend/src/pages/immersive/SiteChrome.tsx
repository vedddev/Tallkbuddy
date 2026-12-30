import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Menu, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { BrandMark } from './BrandMark'
import './landing.css'

const sections = [['How it works', '#how-it-works'], ['Languages', '#languages'], ['Features', '#features']] as const
const guides = [
  ['Getting started', '/docs/getting-started'], ['Live meetings', '/docs/live-meeting'],
  ['Microphone', '/docs/microphone-translation'], ['Windows companion', '/docs/native-helper'],
] as const
const reference = [
  ['Supported languages', '/docs/supported-languages'], ['Privacy and security', '/docs/privacy-security'],
  ['Troubleshooting', '/docs/troubleshooting'], ['Changelog', '/docs/changelog'],
] as const

type Page = 'landing' | 'docs' | 'auth'

function Wordmark({ page }: { page: Page }) {
  const content = <><span><BrandMark /></span>TalkBuddy</>
  return page === 'landing' ? <a className="lp-wordmark" href="#top">{content}</a> : <Link className="lp-wordmark" to="/#top">{content}</Link>
}

/** The menu shared by the public pages. `action` replaces the sign-in button. */
export function SiteHeader({ page, action }: { page: Page; action?: ReactNode }) {
  const { user } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const close = () => setMenuOpen(false)
  useEffect(() => {
    if (!menuOpen) return
    const dismiss = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenuOpen(false); menuButton.current?.focus() } }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [menuOpen])
  return <header className="lp-header"><nav className="lp-wrap lp-nav" aria-label="Main navigation">
    <Wordmark page={page} />
    <div id="lp-menu" className={`lp-links${menuOpen ? ' is-open' : ''}`}>
      {sections.map(([label, hash]) => page === 'landing' ? <a key={hash} href={hash} onClick={close}>{label}</a> : <Link key={hash} to={`/${hash}`} onClick={close}>{label}</Link>)}
      <Link to="/docs" aria-current={page === 'docs' ? 'true' : undefined} onClick={close}>Documentation</Link>
    </div>
    {action ?? <Link className="lp-button lp-button-small" to={user ? '/dashboard' : '/login'}>{user ? 'Open Workspace' : 'Sign in'}</Link>}
    <button ref={menuButton} className="lp-menu-button" type="button" aria-label="Toggle menu" aria-expanded={menuOpen} aria-controls="lp-menu" onClick={() => setMenuOpen(!menuOpen)}>
      {menuOpen ? <X size={22} /> : <Menu size={22} />}
    </button>
  </nav></header>
}

export function SiteFooter({ page }: { page: Page }) {
  const { user } = useAuth()
  return <footer className="lp-footer"><div className="lp-wrap">
    {page === 'landing' && <div className="lp-footer-lead">
      <h2>{user ? 'Your workspace is ready' : 'Have an account or an invitation?'}</h2>
      <Link className="lp-button" to={user ? '/dashboard' : '/login'}>{user ? 'Go to your dashboard' : 'Sign in to TalkBuddy'}</Link>
    </div>}
    <div className="lp-footer-links">
      <Wordmark page={page} />
      <nav aria-label="Guides"><h3>Guides</h3>{guides.map(([label, to]) => <Link key={to} to={to}>{label}</Link>)}</nav>
      <nav aria-label="Reference"><h3>Reference</h3>{reference.map(([label, to]) => <Link key={to} to={to}>{label}</Link>)}</nav>
    </div>
  </div></footer>
}
