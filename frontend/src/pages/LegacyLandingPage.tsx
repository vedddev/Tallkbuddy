import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { ArrowRight, AudioLines, BookOpen, BookText, Captions, Check, ChevronRight, Download, Globe2, GraduationCap, Languages, LockKeyhole, Menu, Mic2, Moon, Play, Search, ShieldCheck, Sparkles, Sun, UsersRound, Volume2, X } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { Logo } from '../components/Logo'
import { Dropdown } from '../components/ui/Controls'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { apiLanguages } from '../lib/languageRegistry'

const sections = [
  { id: 'features', label: 'Features' }, { id: 'how-it-works', label: 'How It Works' },
  { id: 'languages', label: 'Languages' }, { id: 'faq', label: 'FAQ' },
] as const

const features = [
  { icon: Mic2, title: 'Microphone translation', text: 'Interpret speech from a microphone you choose to share.' },
  { icon: AudioLines, title: 'Meeting listener', text: 'Capture supported browser-tab audio with your permission.' },
  { icon: Globe2, title: 'Source detection', text: 'Let speech recognition identify the language, or select it yourself.' },
  { icon: Languages, title: 'Text translation', text: 'Translate written phrases across the enabled languages.' },
  { icon: Captions, title: 'Live captions', text: 'Follow finalized phrases, with optional provisional captions.' },
  { icon: Volume2, title: 'Translated speech', text: 'Hear local playback when an appropriate voice is available.' },
  { icon: Sparkles, title: 'Meeting intelligence', text: 'Request summaries and transcript-grounded answers.' },
  { icon: Search, title: 'Meeting Q&A', text: 'Ask questions about finalized captions, with phrase references.' },
  { icon: BookText, title: 'Custom glossary', text: 'Keep preferred names and terminology consistent.' },
  { icon: Download, title: 'Private exports', text: 'Download transcripts and reports when you choose.' },
] as const

const uses = [
  { icon: UsersRound, title: 'International meetings', text: 'Follow a shared browser tab with translated captions and local speech.' },
  { icon: GraduationCap, title: 'Students and education', text: 'Review a discussion in a language that helps you understand it.' },
  { icon: Globe2, title: 'Multilingual teams', text: 'Keep key terms consistent with a personal glossary.' },
  { icon: Mic2, title: 'Personal conversations', text: 'Interpret your own spoken phrases from your microphone.' },
  { icon: BookOpen, title: 'Language learning', text: 'Compare original and translated captions phrase by phrase.' },
] as const

const faq = [
  { question: 'How does TalkBuddy work?', answer: 'With your permission, TalkBuddy sends complete speech phrases for transcription and translation, then shows captions and offers local translated playback when a compatible voice is available.' },
  { question: 'Which languages can I translate?', answer: 'The enabled translation languages appear above and in the workspace selectors. Speech recognition uses provider language codes; spoken output depends on an installed browser voice or an explicitly configured Azure voice.' },
  { question: 'When does microphone access start?', answer: 'Only after you choose the microphone mode and press its Start control. You can pause or stop, and the browser can deny or revoke permission.' },
  { question: 'Can TalkBuddy listen to a meeting tab?', answer: 'In a supported browser, you can explicitly share a tab and enable its audio. A normal website cannot silently capture another tab. Translated playback stays on your device.' },
  { question: 'Can it summarize a meeting?', answer: 'Yes. You explicitly request a report from finalized captions. The transcript text is sent to the configured AI provider, and generated reports may be inaccurate.' },
  { question: 'Is translation history saved?', answer: 'History saving is off by default. You must enable it in Settings and opt in for a session. You can delete saved sessions from History.' },
  { question: 'Can I export a transcript?', answer: 'Yes. Finalized captions can be exported as TXT, SRT, or PDF. Meeting reports can be exported as TXT or Markdown, or printed to PDF through your browser.' },
  { question: 'Which browsers work?', answer: 'A current Chromium-based browser is recommended for tab audio. Microphone and speech playback features depend on browser permissions, AudioWorklet support, and installed voices.' },
] as const

function moveAction(event: PointerEvent<HTMLElement>) {
  if (event.pointerType === 'touch' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const bounds = event.currentTarget.getBoundingClientRect()
  if (!bounds.width || !bounds.height) return
  const x = event.clientX - bounds.left
  const y = event.clientY - bounds.top
  event.currentTarget.style.setProperty('--cursor-x', `${x}px`)
  event.currentTarget.style.setProperty('--cursor-y', `${y}px`)
  event.currentTarget.style.setProperty('--magnet-x', `${((x / bounds.width) - .5) * 5}px`)
  event.currentTarget.style.setProperty('--magnet-y', `${((y / bounds.height) - .5) * 4}px`)
}

function leaveAction(event: PointerEvent<HTMLElement>) {
  event.currentTarget.style.removeProperty('--magnet-x')
  event.currentTarget.style.removeProperty('--magnet-y')
}

function SectionHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <div className="max-w-2xl"><p className="eyebrow">{eyebrow}</p><h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2><p className="mt-3 text-sm leading-6 text-muted sm:text-base">{description}</p></div>
}

function Demo() {
  return <div className="panel min-w-0 overflow-hidden shadow-[var(--shadow-popover)]" aria-label="Illustrative translation demonstration">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5"><span className="flex items-center gap-2 text-sm font-semibold"><AudioLines size={17} className="text-accent" aria-hidden="true" />Live interpretation</span><span className="rounded-md border border-line bg-raised px-2 py-1 text-[11px] font-medium text-muted">Illustrative demo · No audio captured</span></div>
    <div className="space-y-4 p-4 sm:p-5"><div className="flex flex-wrap items-center gap-2 text-xs text-muted"><span className="rounded-md bg-raised px-2 py-1">English</span><ArrowRight size={14} aria-hidden="true" /><span className="rounded-md bg-raised px-2 py-1">Hindi</span><span className="ml-auto inline-flex items-center gap-1 text-accent"><span className="h-1.5 w-1.5 rounded-full bg-accent" />Example phrase</span></div>
      <div className="flex h-12 items-end justify-center gap-1 rounded-lg bg-raised px-3 py-2" aria-hidden="true">{[13, 22, 30, 17, 36, 25, 16, 29, 38, 21, 31, 15, 26, 34, 18, 12].map((height, index) => <span key={index} className="demo-wave w-1 rounded-full bg-accent" style={{ height, animationDelay: `${index * 70}ms` }} />)}</div>
      <div className="rounded-lg border border-line p-4"><p className="text-xs font-medium text-muted">Original · English</p><p className="mt-2 break-words text-sm leading-6">Hello everyone, welcome to our meeting.</p></div>
      <div className="rounded-lg border border-line bg-raised p-4"><p className="text-xs font-medium text-accent">Translated · Hindi</p><p lang="hi-IN" className="mt-2 break-words text-base leading-7">नमस्ते सभी को, हमारी बैठक में आपका स्वागत है।</p></div>
      <p className="flex items-center gap-2 text-xs text-muted"><Play size={14} aria-hidden="true" />Illustrative translation progress · Playback depends on a compatible voice.</p>
    </div>
  </div>
}

export function LandingPage() {
  const { user } = useAuth()
  const { hash } = useLocation()
  const { theme, preference, setTheme } = useTheme()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuTrigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (hash) window.requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView?.())
  }, [hash])
  useEffect(() => {
    if (!menuOpen) return
    const onEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenuOpen(false); menuTrigger.current?.focus() } }
    document.addEventListener('keydown', onEscape)
    return () => document.removeEventListener('keydown', onEscape)
  }, [menuOpen])
  const workspace = user ? '/dashboard' : '/register'

  return <div className="min-h-screen overflow-x-clip bg-canvas text-foreground">
    <header className="relative z-20 border-b border-line bg-canvas"><div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6 lg:px-8"><Logo /><nav aria-label="Public navigation" className="hidden items-center gap-5 lg:flex">{sections.map(({ id, label }) => <a key={id} href={`#${id}`} className="rounded-md text-xs font-medium text-muted transition-colors duration-150 hover:text-foreground">{label}</a>)}</nav><div className="flex shrink-0 items-center gap-2 sm:gap-3 lg:gap-5"><div className="landing-theme-toggle inline-flex"><Dropdown label={`Theme: ${preference}`} triggerContent={theme === 'dark' ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />} items={[
      { label: 'Dark theme', onSelect: () => setTheme('dark') }, { label: 'Light theme', onSelect: () => setTheme('light') }, { label: 'System theme', onSelect: () => setTheme('system') },
    ]} /></div><Link to={user ? '/dashboard' : '/login'} className="hidden h-10 items-center whitespace-nowrap rounded-lg px-3 text-sm font-medium text-muted transition-[background-color,color] duration-150 hover:bg-raised hover:text-foreground sm:inline-flex">{user ? 'Dashboard' : 'Sign In'}</Link><Link to={workspace} className="btn-primary landing-action landing-action-primary hidden h-11 shrink-0 items-center gap-2.5 whitespace-nowrap px-5 sm:inline-flex" onPointerMove={moveAction} onPointerLeave={leaveAction}>{user ? 'Open Workspace' : 'Get Started'}<ArrowRight size={16} className="landing-action-arrow shrink-0" aria-hidden="true" /></Link><button ref={menuTrigger} type="button" className="icon-btn lg:hidden" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} aria-controls="mobile-public-nav" onClick={() => setMenuOpen((open) => !open)}>{menuOpen ? <X size={20} /> : <Menu size={20} />}</button></div></div>
      {menuOpen && <nav id="mobile-public-nav" aria-label="Mobile public navigation" className="grid gap-1 border-t border-line bg-sidebar px-4 py-3 lg:hidden">{sections.map(({ id, label }) => <a key={id} href={`#${id}`} onClick={() => setMenuOpen(false)} className="rounded-md px-3 py-2 text-sm text-foreground hover:bg-raised">{label}</a>)}<Link to={user ? '/dashboard' : '/login'} onClick={() => setMenuOpen(false)} className="rounded-md px-3 py-2 text-sm text-foreground hover:bg-raised">{user ? 'Open Workspace' : 'Sign In'}</Link><Link to={workspace} onClick={() => setMenuOpen(false)} className="rounded-md px-3 py-2 text-sm font-semibold text-accent hover:bg-raised">{user ? 'Open Workspace' : 'Get Started'}</Link></nav>}
    </header>
    <main>
      <section className="mx-auto grid max-w-6xl min-w-0 items-center gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,.95fr)] lg:gap-14 lg:py-28"><div className="min-w-0"><p className="eyebrow">AI-POWERED INTERPRETATION</p><h1 className="mt-4 max-w-2xl text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl xl:text-6xl">Speak your language. <span className="text-accent">Connect with the world.</span></h1><p className="mt-5 max-w-xl text-base leading-7 text-muted">Translate conversations in real time, understand multilingual meetings, and communicate naturally with AI-powered interpretation.</p><div className="mt-8 flex flex-wrap gap-3"><Link to={workspace} className="btn-primary landing-action landing-action-primary" onPointerMove={moveAction} onPointerLeave={leaveAction}>{user ? 'Open Workspace' : 'Get Started'} <ArrowRight size={16} className="landing-action-arrow" aria-hidden="true" /></Link><a href="#features" className="btn-secondary landing-action landing-action-secondary" onPointerMove={moveAction} onPointerLeave={leaveAction}>Explore Features</a></div><p className="mt-6 max-w-lg text-xs leading-5 text-muted">Audio capture always requires your permission. Translated speech plays locally; it is not broadcast into other meeting apps.</p></div><Demo /></section>

      <section id="features" className="scroll-mt-6 bg-sidebar"><div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20"><SectionHeading eyebrow="WHAT YOU CAN DO" title="One workspace for multilingual conversations" description="Use the tools already available in TalkBuddy, from live interpretation to private transcript exports." /><div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{features.map(({ icon: Icon, title, text }) => <article key={title} className="panel min-w-0 p-4"><span className="grid h-9 w-9 place-items-center rounded-md bg-raised text-accent"><Icon size={18} aria-hidden="true" /></span><h3 className="mt-4 text-sm font-semibold">{title}</h3><p className="mt-2 text-xs leading-5 text-muted">{text}</p></article>)}</div></div></section>

      <section id="how-it-works" className="scroll-mt-6"><div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20"><SectionHeading eyebrow="A CLEAR PATH" title="How it works" description="You control the source, languages, and whether anything is saved." /><div className="mt-8 grid gap-4 md:grid-cols-3">{[
        { icon: Languages, title: 'Choose your languages', text: 'Select a source language or use automatic detection, then choose a target.' },
        { icon: Mic2, title: 'Speak or share a tab', text: 'Grant microphone or supported browser-tab audio access when you are ready.' },
        { icon: Captions, title: 'Follow the interpretation', text: 'Read translated captions and hear speech locally when a matching voice is available.' },
      ].map(({ icon: Icon, title, text }, index) => <article key={title} className="panel p-5"><div className="flex items-center justify-between"><Icon size={20} className="text-accent" aria-hidden="true" /><span className="text-xs font-semibold text-muted">0{index + 1}</span></div><h3 className="mt-5 text-base font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-muted">{text}</p></article>)}</div></div></section>

      <section id="languages" className="scroll-mt-6 bg-sidebar"><div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20"><SectionHeading eyebrow="LANGUAGES" title="Built for conversations across languages" description="These options come from TalkBuddy's shared language registry. Voice availability depends on your browser, device, or optional configured Azure speech." /><div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{apiLanguages.map((language) => <article key={language.code} className="panel min-w-0 p-4"><div className="flex items-start justify-between gap-2"><h3 className="text-sm font-semibold">{language.name}</h3><span className="rounded bg-raised px-1.5 py-0.5 text-[10px] font-medium text-muted">{language.code}</span></div><p className="mt-2 break-words text-sm text-muted" lang={language.speech_tag}>{language.native}</p><div className="mt-4 space-y-1 text-[11px] leading-4 text-muted"><p className="flex items-center gap-1.5"><Check size={12} className="text-accent" aria-hidden="true" />Text translation enabled</p><p>STT language code configured</p><p>Speech voice: device/provider dependent</p></div></article>)}</div><p className="mt-5 text-xs leading-5 text-muted">Configured recognition codes are not a claim of verified recognition quality for every language. A matching voice is never guaranteed.</p></div></section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20"><SectionHeading eyebrow="USE CASES" title="Useful wherever understanding matters" description="Designed for conversations you choose to interpret, without claims of automatic meeting-platform broadcasting." /><div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{uses.map(({ icon: Icon, title, text }) => <article key={title} className="panel p-5"><Icon size={19} className="text-accent" aria-hidden="true" /><h3 className="mt-4 text-sm font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-muted">{text}</p></article>)}</div></section>

      <section id="privacy" className="bg-sidebar"><div className="mx-auto grid max-w-6xl gap-7 px-4 py-16 sm:px-6 sm:py-20 md:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)]"><div><span className="grid h-10 w-10 place-items-center rounded-lg bg-raised text-accent"><ShieldCheck size={20} aria-hidden="true" /></span><SectionHeading eyebrow="PRIVACY" title="Your conversation, your choice" description="TalkBuddy asks before capture or persistence, and keeps diagnostic exports free of conversation content." /></div><ul className="grid gap-3 text-sm leading-6 text-muted">{[
        'Microphone and browser-tab audio require explicit browser permission.',
        'Translation history is off by default and requires session-level opt-in.',
        'Meeting reports remain in page memory; they are generated only when requested.',
        'Audio and text may be sent to configured AI providers for processing.',
        'Diagnostic exports exclude raw audio, transcripts, credentials, and personal identifiers.',
      ].map((item) => <li key={item} className="panel flex gap-3 p-4"><LockKeyhole size={16} className="mt-1 shrink-0 text-accent" aria-hidden="true" />{item}</li>)}</ul></div></section>

      <section id="faq" className="scroll-mt-6 mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20"><SectionHeading eyebrow="QUESTIONS" title="Frequently asked questions" description="Practical details about capture, languages, privacy, and exports." /><div className="mt-8 grid gap-2">{faq.map(({ question, answer }) => <details key={question} className="panel group min-w-0"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 text-sm font-semibold marker:hidden sm:px-5">{question}<ChevronRight size={17} className="shrink-0 text-muted transition-transform duration-150 group-open:rotate-90" aria-hidden="true" /></summary><p className="px-4 pb-5 text-sm leading-6 text-muted sm:px-5">{answer}</p></details>)}</div></section>

      <section className="bg-sidebar"><div className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6 sm:py-20"><p className="eyebrow">READY WHEN YOU ARE</p><h2 className="mx-auto mt-3 max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">Make the next conversation easier to follow.</h2><p className="mx-auto mt-4 max-w-lg text-sm leading-6 text-muted">Start with text, your microphone, or a browser tab. You choose when each tool runs.</p><div className="mt-7 flex flex-wrap justify-center gap-3"><Link to={workspace} className="btn-primary landing-action landing-action-primary" onPointerMove={moveAction} onPointerLeave={leaveAction}>{user ? 'Open Workspace' : 'Get Started'}<ArrowRight size={16} className="landing-action-arrow" aria-hidden="true" /></Link>{!user && <Link to="/login" className="btn-secondary landing-action landing-action-secondary" onPointerMove={moveAction} onPointerLeave={leaveAction}>Sign In</Link>}</div></div></section>
    </main>
    <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-7 text-xs text-muted sm:px-6"><span>© TalkBuddy · Local interpretation with your permission</span><div className="flex flex-wrap gap-4"><a href="#privacy" className="hover:text-foreground">Privacy approach</a><Link to="/docs" className="hover:text-foreground">Documentation</Link><a href="https://github.com/vedddev/Tallkbuddy" target="_blank" rel="noopener noreferrer" className="hover:text-foreground">Project documentation</a><a href="#faq" className="hover:text-foreground">FAQ</a></div></footer>
  </div>
}
