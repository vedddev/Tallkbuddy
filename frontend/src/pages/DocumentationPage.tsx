import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Clipboard, Search } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { documentationTopics, findDocumentationTopic, searchDocumentation, type DocumentationTopic } from '../lib/documentation'
import { apiLanguages } from '../lib/languageRegistry'
import { SiteFooter, SiteHeader } from './immersive/SiteChrome'
import './documentation.css'

const commonTasks = [
  { label: 'Connect Native Helper', to: '/docs/native-helper#connect-native-helper' },
  { label: 'Translate YouTube videos', to: '/docs/live-meeting#meeting-apps' },
  { label: 'Translate Google Meet conversations', to: '/docs/live-meeting#meeting-apps' },
  { label: 'Configure microphone devices', to: '/docs/microphone-translation#choose-a-device' },
  { label: 'Fix connection errors', to: '/docs/troubleshooting#connection-errors' },
  { label: 'Use floating captions', to: '/docs/floating-widget#open-floating-captions' },
]

const [firstGuide] = documentationTopics
const inCategory = (category: DocumentationTopic['category']) => documentationTopics.filter((topic) => topic.category === category)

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
  return <div className="docs-search">
    <label className="docs-search-field"><Search size={21} aria-hidden="true" /><input ref={input} aria-label="Search documentation" type="search" autoComplete="off" value={query} placeholder="Search the guides" onChange={(event) => { setQuery(event.target.value); setSelected(0) }} onKeyDown={(event) => {
      if (event.key === 'Escape') { setQuery(''); input.current?.blur() }
      if (event.key === 'ArrowDown' && results.length) { event.preventDefault(); setSelected((value) => (value + 1) % results.length) }
      if (event.key === 'ArrowUp' && results.length) { event.preventDefault(); setSelected((value) => (value + results.length - 1) % results.length) }
      if (event.key === 'Enter' && results[selected]) { event.preventDefault(); choose(results[selected]) }
    }} /><kbd aria-label={`Shortcut ${shortcut}`}>{shortcut}</kbd></label>
    {query.trim() && <div className="docs-search-results" role="listbox" aria-label="Documentation search results">
      {results.length ? results.map((topic, index) => <button type="button" role="option" aria-selected={selected === index} key={topic.slug} onMouseEnter={() => setSelected(index)} onClick={() => choose(topic)}><strong>{topic.title}</strong><small>{topic.description}</small></button>)
        : <p role="status">No matching guides. Try a different search.</p>}
    </div>}
  </div>
}

function TopicTile({ category, className = '' }: { category: DocumentationTopic['category']; className?: string }) {
  return <div className={`docs-tile ${className}`}>
    <h3>{category}</h3>
    <ul>{inCategory(category).map((topic) => <li key={topic.slug}><Link to={`/docs/${topic.slug}`}><strong>{topic.title}</strong><span>{topic.description}</span></Link></li>)}</ul>
  </div>
}

function DocumentationHome() {
  return <main id="main-content">
    <div className="docs-top"><div className="docs-hero lp-wrap">
      <h1>Everything you need to get started</h1>
      <p>Learn how to translate conversations, meetings and media in real time with TalkBuddy.</p>
      <DocumentationSearch />
      <nav className="docs-tasks" aria-label="Common tasks">{commonTasks.map((task) => <Link to={task.to} key={task.label}>{task.label}</Link>)}</nav>
    </div></div>
    <div className="docs-sheet"><section className="docs-topics lp-wrap" aria-labelledby="docs-topics">
      <h2 id="docs-topics">Explore all topics</h2>
      <div className="docs-tiles">
        <div className="docs-tile docs-tile-start">
          <div><h3>{firstGuide.title}</h3><p>{firstGuide.description}</p><ol>{firstGuide.sections[0].steps?.map((step) => <li key={step}>{step}</li>)}</ol></div>
          <Link className="lp-button" to={`/docs/${firstGuide.slug}`}>Open Getting Started</Link>
        </div>
        <TopicTile category="Interpretation" />
        <TopicTile category="Workspace" className="docs-tile-workspace" />
        <TopicTile category="Reference" />
      </div>
    </section></div>
  </main>
}

function CopyCommand({ command }: { command: string }) {
  const [state, setState] = useState<'ready' | 'copied' | 'error'>('ready')
  return <div className="docs-code"><code tabIndex={0}>{command}</code><button type="button" onClick={async () => { try { await navigator.clipboard.writeText(command); setState('copied') } catch { setState('error') } }} aria-label="Copy command">{state === 'copied' ? <Check size={16} /> : <Clipboard size={16} />}{state === 'copied' ? 'Copied' : state === 'error' ? 'Copy failed' : 'Copy'}</button></div>
}

function DocumentationArticle({ topic }: { topic: DocumentationTopic }) {
  const index = documentationTopics.findIndex((item) => item.slug === topic.slug)
  const previous = index > 0 ? documentationTopics[index - 1] : null
  const next = index >= 0 && index < documentationTopics.length - 1 ? documentationTopics[index + 1] : null
  const sectionLinks = topic.sections.map((section) => <a key={section.id} href={`#${section.id}`}>{section.title}</a>)
  return <main id="main-content">
    <div className="docs-top"><div className="docs-layout docs-head lp-wrap"><div>
      <nav aria-label="Breadcrumb" className="docs-breadcrumb"><Link to="/docs">Documentation</Link><span aria-hidden="true">/</span><span>{topic.category}</span></nav>
      <h1>{topic.title}</h1>
      <p>{topic.description}</p>
    </div></div></div>
    <div className="docs-sheet"><div className="docs-layout docs-body lp-wrap">
      <aside className="docs-sidebar" aria-label="Documentation topics">{(['Start here', 'Interpretation', 'Workspace', 'Reference'] as const).map((category) => <div key={category}>
        <p>{category}</p>{inCategory(category).map((item) => <Link key={item.slug} to={`/docs/${item.slug}`} aria-current={item.slug === topic.slug ? 'page' : undefined}>{item.title}</Link>)}
      </div>)}</aside>
      <article>
        <div className="docs-mobile-toc"><details key={topic.slug}><summary>On this page <ChevronDown size={18} aria-hidden="true" /></summary>{sectionLinks}</details></div>
        {topic.sections.map((section) => <section id={section.id} key={section.id} className="docs-section">
          <h2>{section.title}</h2>
          {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          {topic.slug === 'supported-languages' && section.id === 'language-list' && <ul className="docs-languages">{apiLanguages.map((language) => <li key={language.code}><strong>{language.name}</strong><span lang={language.speech_tag}>{language.native}</span><code>{language.code}</code></li>)}</ul>}
          {section.steps && <ol>{section.steps.map((step) => <li key={step}>{step}</li>)}</ol>}
          {section.command && <CopyCommand key={section.command} command={section.command} />}
          {section.note && <div className={`docs-note docs-note-${section.note.kind}`}><strong>{section.note.kind === 'warning' ? 'Important' : 'Good to know'}</strong><p>{section.note.text}</p></div>}
        </section>)}
        <nav className="docs-pager" aria-label="Article pagination">
          {previous && <Link to={`/docs/${previous.slug}`}><span>Previous</span><strong>{previous.title}</strong></Link>}
          {next && <Link to={`/docs/${next.slug}`}><span>Next</span><strong>{next.title}</strong></Link>}
        </nav>
      </article>
      <aside className="docs-toc" aria-label="On this page"><p>On this page</p>{sectionLinks}</aside>
    </div></div>
  </main>
}

function GuideNotFound() {
  return <main id="main-content" className="docs-top"><div className="docs-missing lp-wrap">
    <h1>Guide not found</h1>
    <p>That documentation page is unavailable.</p>
    <Link className="lp-button" to="/docs">Explore all topics</Link>
  </div></main>
}

export function DocumentationPage() {
  const { slug } = useParams()
  const { pathname, hash } = useLocation()
  const topic = findDocumentationTopic(slug)
  useEffect(() => {
    if (!hash) { window.scrollTo({ top: 0, behavior: 'instant' }); return }
    const frame = window.requestAnimationFrame(() => document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView?.())
    return () => window.cancelAnimationFrame(frame)
  }, [pathname, hash])
  return <div className="landing docs">
    <a className="lp-skip" href="#main-content">Skip to content</a>
    <SiteHeader page="docs" />
    {!slug ? <DocumentationHome /> : topic ? <DocumentationArticle topic={topic} /> : <GuideNotFound />}
    <SiteFooter page="docs" />
  </div>
}
