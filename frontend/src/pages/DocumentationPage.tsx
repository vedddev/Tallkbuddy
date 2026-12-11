import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, AudioLines, BookOpen, BookText, Check, ChevronDown, CircleHelp, Clipboard, Headphones, Keyboard, Languages, Menu, Mic2, Monitor, Moon, Search, ShieldCheck, Sparkles, Sun, Video, X, type LucideIcon } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Logo } from '../components/Logo'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { documentationTopics, findDocumentationTopic, searchDocumentation, type DocumentationTopic } from '../lib/documentation'
import { apiLanguages } from '../lib/languageRegistry'

const topicIcons: Record<string, LucideIcon> = {
  'getting-started': BookOpen, 'native-helper': Monitor, 'live-meeting': Video,
  'microphone-translation': Mic2, 'browser-tab-mode': AudioLines, 'floating-widget': Headphones,
  'meeting-intelligence': Sparkles, 'personal-glossary': BookText, 'supported-languages': Languages,
  'privacy-security': ShieldCheck, 'keyboard-shortcuts': Keyboard, troubleshooting: CircleHelp,
}

const popularGuides = [
  { label: 'Connect Native Helper', to: '/docs/native-helper#connect-native-helper' },
  { label: 'Translate YouTube videos', to: '/docs/live-meeting#meeting-apps' },
  { label: 'Translate Google Meet conversations', to: '/docs/live-meeting#meeting-apps' },
  { label: 'Configure microphone devices', to: '/docs/microphone-translation#choose-a-device' },
  { label: 'Fix connection errors', to: '/docs/troubleshooting#connection-errors' },
  { label: 'Use floating captions', to: '/docs/floating-widget#open-floating-captions' },
]

function DocumentationNav() {
  const { user } = useAuth()
  const { theme, toggle } = useTheme()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!menuOpen) return
    const dismiss = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenuOpen(false); menuButton.current?.focus() } }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [menuOpen])
  const items = [
    { label: 'Documentation', to: '/docs' }, { label: 'Features', to: '/#features' },
    { label: 'FAQ', to: '/#faq' }, { label: 'Changelog', to: '/docs/changelog' },
  ]
  return <header className="docs-nav"><div className="docs-container docs-nav-inner">
    <Logo />
    <nav aria-label="Documentation navigation" className="docs-nav-links">{items.map((item) => <Link key={item.label} to={item.to} className="docs-nav-link">{item.label}</Link>)}</nav>
    <div className="docs-nav-actions"><button type="button" className="docs-theme-button" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={toggle}>{theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}</button><Link className="docs-workspace-button" to={user ? '/dashboard' : '/login'}>Open Workspace <ArrowRight size={16} aria-hidden="true" /></Link><button ref={menuButton} type="button" className="docs-menu-button" aria-label={menuOpen ? 'Close documentation menu' : 'Open documentation menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button></div>
  </div>{menuOpen && <nav aria-label="Mobile documentation navigation" className="docs-mobile-nav">{items.map((item) => <Link key={item.label} to={item.to} onClick={() => setMenuOpen(false)}>{item.label}</Link>)}<Link to={user ? '/dashboard' : '/login'} onClick={() => setMenuOpen(false)}>Open Workspace</Link></nav>}</header>
}

function DocumentationArt() {
  return <svg className="docs-art" viewBox="0 0 560 430" role="img" aria-labelledby="docs-art-title">
    <title id="docs-art-title">Illustration of translated captions, audio waves, and a floating microphone widget</title>
    <defs><linearGradient id="docs-accent" x1="0" x2="1"><stop stopColor="var(--brand-primary)" /><stop offset="1" stopColor="var(--brand-highlight)" /></linearGradient><filter id="docs-shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="14" stdDeviation="18" floodColor="var(--brand-rich)" floodOpacity=".16" /></filter></defs>
    <g opacity=".3" stroke="currentColor" fill="none"><path d="M30 86h72M458 62h68M30 340h74M470 350h60M64 55v57M496 305v61" /><circle cx="84" cy="370" r="3" fill="currentColor" /><circle cx="483" cy="84" r="3" fill="currentColor" /></g>
    <g filter="url(#docs-shadow)"><rect x="118" y="84" width="388" height="255" rx="20" className="docs-svg-surface" /><path d="M118 133h388" stroke="var(--brand-primary)" strokeOpacity=".25" /><circle cx="143" cy="109" r="5" fill="var(--brand-secondary)" /><circle cx="161" cy="109" r="5" fill="var(--brand-secondary)" opacity=".6" /><circle cx="179" cy="109" r="5" fill="var(--brand-secondary)" opacity=".35" /><rect x="388" y="101" width="92" height="16" rx="8" fill="var(--brand-primary)" opacity=".12" />
      <rect x="145" y="155" width="332" height="64" rx="12" fill="var(--brand-primary)" opacity=".09" /><text x="161" y="177" fill="var(--color-primary)" fontSize="10" fontWeight="700">ORIGINAL · ENGLISH</text><text x="161" y="198" className="docs-svg-text" fontSize="13">Hello everyone, welcome to the meeting.</text>
      <rect x="145" y="231" width="332" height="77" rx="12" fill="var(--brand-primary)" opacity=".15" /><text x="161" y="253" fill="var(--color-primary)" fontSize="10" fontWeight="700">TRANSLATED · HINDI</text><text x="161" y="282" className="docs-svg-text" fontSize="16">नमस्ते, बैठक में आपका स्वागत है।</text>
    </g>
    <g className="docs-float-one" filter="url(#docs-shadow)"><rect x="44" y="218" width="132" height="92" rx="16" className="docs-svg-surface" /><circle cx="69" cy="242" r="8" fill="url(#docs-accent)" /><text x="85" y="246" className="docs-svg-text" fontSize="11" fontWeight="700">Listening</text><path d="M59 281v-12m11 18v-23m11 13v-16m11 25v-28m11 18v-15m11 19v-21m11 16v-11m11 18v-20m11 15v-10" stroke="var(--brand-primary)" strokeWidth="4" strokeLinecap="round" /></g>
    <g className="docs-float-two" filter="url(#docs-shadow)"><rect x="194" y="324" width="214" height="48" rx="24" fill="var(--color-surface-raised)" stroke="var(--brand-secondary)" /><circle cx="225" cy="348" r="14" fill="var(--brand-primary)" /><path d="M225 340v10m-5-4a5 5 0 0 0 10 0m-5 5v4" stroke="white" strokeWidth="1.6" strokeLinecap="round" fill="none" /><path d="M262 350v-5m9 9v-14m9 11v-8m9 14v-21m9 13v-7m9 10v-12m9 9v-6m9 12v-16" stroke="var(--brand-highlight)" strokeWidth="4" strokeLinecap="round" /><circle cx="377" cy="348" r="5" fill="var(--brand-highlight)" /></g>
  </svg>
}

function DocumentationSearch() {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const results = useMemo(() => searchDocumentation(query).slice(0, 8), [query])
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); input.current?.focus() }
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])
  const choose = (topic: DocumentationTopic) => { setQuery(''); navigate(`/docs/${topic.slug}`) }
  return <div className="docs-search-wrap"><div className="docs-search-field"><Search size={21} aria-hidden="true" /><input ref={input} aria-label="Search documentation" type="search" autoComplete="off" value={query} onChange={(event) => { setQuery(event.target.value); setSelected(0) }} onKeyDown={(event) => {
    if (event.key === 'Escape') { setQuery(''); input.current?.blur() }
    if (event.key === 'ArrowDown' && results.length) { event.preventDefault(); setSelected((value) => (value + 1) % results.length) }
    if (event.key === 'ArrowUp' && results.length) { event.preventDefault(); setSelected((value) => (value + results.length - 1) % results.length) }
    if (event.key === 'Enter' && results[selected]) { event.preventDefault(); choose(results[selected]) }
  }} placeholder="Search guides, features, and troubleshooting..." /><kbd aria-label={`Shortcut ${shortcut}`}>{shortcut}</kbd></div>
    {query.trim() && <div className="docs-search-results" role="listbox" aria-label="Documentation search results">{results.length ? results.map((topic, index) => <button type="button" role="option" aria-selected={selected === index} key={topic.slug} onMouseEnter={() => setSelected(index)} onClick={() => choose(topic)}><span><strong>{topic.title}</strong><small>{topic.description}</small></span><ArrowRight size={16} aria-hidden="true" /></button>) : <p role="status">No matching guides. Try a different search.</p>}</div>}
  </div>
}

function DocumentationLanding() {
  return <><section className="docs-hero"><div className="docs-container docs-hero-grid"><div className="docs-hero-copy"><p className="docs-eyebrow"><span /> TalkBuddy Documentation</p><h1>Everything You Need to Get Started</h1><p className="docs-hero-description">Learn how to translate conversations, meetings, and media in real time with TalkBuddy.</p><DocumentationSearch /><p className="docs-search-hint">Search guides or browse the topics below. Press <kbd>Ctrl K</kbd> or <kbd>⌘ K</kbd> to search.</p></div><DocumentationArt /></div></section>
    <main><section className="docs-topics"><div className="docs-container"><div className="docs-section-heading"><div><p className="docs-eyebrow">THE KNOWLEDGE BASE</p><h2>Explore All Topics</h2><p>Find practical steps for the tools available in TalkBuddy.</p></div><span>{documentationTopics.length} guides</span></div><div className="docs-topic-grid">{documentationTopics.map((topic, index) => { const Icon = topicIcons[topic.slug]; return <Link to={`/docs/${topic.slug}`} className="docs-topic-card" key={topic.slug}><span className={`docs-topic-icon docs-topic-icon-${index % 4}`}><Icon size={22} strokeWidth={1.9} aria-hidden="true" /></span><h3>{topic.title}</h3><p>{topic.description}</p><span className="docs-read-link">Read Guide <ArrowRight size={16} aria-hidden="true" /></span></Link> })}</div></div></section>
      <section className="docs-popular docs-container"><div className="docs-section-heading"><div><p className="docs-eyebrow">QUICK ANSWERS</p><h2>Popular guides</h2><p>Jump straight to the steps people need most.</p></div></div><div className="docs-popular-grid">{popularGuides.map((guide) => <Link to={guide.to} key={guide.label}><BookOpen size={17} aria-hidden="true" /><span>{guide.label}</span><ArrowRight size={15} aria-hidden="true" /></Link>)}</div></section></main>
  </>
}

function CopyCommand({ command }: { command: string }) {
  const [state, setState] = useState<'ready' | 'copied' | 'error'>('ready')
  return <div className="docs-code"><code>{command}</code><button type="button" onClick={async () => { try { await navigator.clipboard.writeText(command); setState('copied') } catch { setState('error') } }} aria-label="Copy command">{state === 'copied' ? <Check size={16} /> : <Clipboard size={16} />}{state === 'copied' ? 'Copied' : state === 'error' ? 'Copy failed' : 'Copy'}</button></div>
}

function DocumentationArticle({ topic }: { topic: DocumentationTopic }) {
  const location = useLocation()
  const index = documentationTopics.findIndex((item) => item.slug === topic.slug)
  const previous = index > 0 ? documentationTopics[index - 1] : null
  const next = index >= 0 && index < documentationTopics.length - 1 ? documentationTopics[index + 1] : null
  useEffect(() => {
    if (location.hash) window.requestAnimationFrame(() => document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView?.())
    else window.scrollTo(0, 0)
  }, [location.pathname, location.hash])
  return <main className="docs-container docs-article-layout"><aside className="docs-article-sidebar" aria-label="Documentation topics"><Link to="/docs" className="docs-back"><ArrowLeft size={16} /> All documentation</Link>{(['Start here', 'Interpretation', 'Workspace', 'Reference'] as const).map((category) => <div key={category}><p>{category}</p>{documentationTopics.filter((item) => item.category === category).map((item) => <Link key={item.slug} to={`/docs/${item.slug}`} aria-current={item.slug === topic.slug ? 'page' : undefined}>{item.title}</Link>)}</div>)}</aside>
    <article className="docs-article"><nav aria-label="Breadcrumb" className="docs-breadcrumb"><Link to="/docs">Documentation</Link><span>/</span><span>{topic.title}</span></nav><p className="docs-eyebrow">{topic.category}</p><h1>{topic.title}</h1><p className="docs-article-lead">{topic.description}</p><div className="docs-mobile-toc"><details><summary>On this page <ChevronDown size={16} /></summary>{topic.sections.map((section) => <a href={`#${section.id}`} key={section.id}>{section.title}</a>)}</details></div>
      {topic.sections.map((section) => <section id={section.id} key={section.id} className="docs-article-section"><h2>{section.title}</h2>{section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}{topic.slug === 'supported-languages' && section.id === 'language-list' && <ul className="docs-language-list">{apiLanguages.map((language) => <li key={language.code}><strong>{language.name}</strong><span lang={language.speech_tag}>{language.native}</span><code>{language.code}</code></li>)}</ul>}{section.steps && <ol>{section.steps.map((step) => <li key={step}>{step}</li>)}</ol>}{section.command && <CopyCommand command={section.command} />}{section.note && <div className={`docs-callout docs-callout-${section.note.kind}`}><strong>{section.note.kind === 'warning' ? 'Important' : 'Good to know'}</strong><p>{section.note.text}</p></div>}</section>)}
      <nav className="docs-article-next" aria-label="Article pagination">{previous ? <Link to={`/docs/${previous.slug}`}><span><ArrowLeft size={15} /> Previous</span><strong>{previous.title}</strong></Link> : <span />}{next && <Link to={`/docs/${next.slug}`}><span>Next <ArrowRight size={15} /></span><strong>{next.title}</strong></Link>}</nav>
    </article><aside className="docs-article-toc" aria-label="On this page"><p>ON THIS PAGE</p>{topic.sections.map((section) => <a key={section.id} href={`#${section.id}`}>{section.title}</a>)}</aside></main>
}

export function DocumentationPage() {
  const { slug } = useParams()
  const topic = findDocumentationTopic(slug)
  return <div className="docs-page"><DocumentationNav />{slug ? topic ? <DocumentationArticle topic={topic} /> : <main className="docs-container docs-not-found"><CircleHelp size={32} /><h1>Guide not found</h1><p>That documentation page is unavailable.</p><Link className="btn-primary" to="/docs">Explore all topics</Link></main> : <DocumentationLanding />}<footer className="docs-footer docs-container"><span>TalkBuddy Documentation</span><span>Capture requires permission. Translated speech plays locally.</span><Link to="/docs/changelog">Changelog</Link></footer></div>
}
