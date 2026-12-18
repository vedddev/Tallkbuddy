import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { BrandMark } from './BrandMark'
import type { ScenePhases } from './Scene'
import './intro.css'

const Scene = lazy(() => import('./Scene').then(module => ({ default: module.Scene })))
const HeroWaveform = lazy(() => import('./Scene').then(module => ({ default: module.HeroWaveform })))

gsap.registerPlugin(ScrollTrigger)
const examples = {
  en: { name: 'English', text: 'Different languages. One conversation.' },
  hi: { name: 'हिन्दी', text: 'अलग-अलग भाषाएँ। एक बातचीत।' },
  ja: { name: '日本語', text: '異なる言語。ひとつの会話。' },
  fr: { name: 'Français', text: 'Des langues différentes. Une seule conversation.' },
} as const
type Language = keyof typeof examples
const products = [
  { id: 'browser', number: '01', name: 'Browser translator', category: 'IN YOUR BROWSER', description: 'Translate spoken audio from a shared browser tab, with original and translated captions side by side.' },
  { id: 'desktop', number: '02', name: 'Windows companion', category: 'BEYOND THE BROWSER', description: 'Explicitly capture a selected microphone or Windows playback endpoint and keep interpretation available from the desktop.' },
  { id: 'widget', number: '03', name: 'Floating captions', category: 'ALWAYS IN VIEW', description: 'Keep final translated captions visible in a compact floating widget while you work in other applications.' },
  { id: 'intelligence', number: '04', name: 'Meeting intelligence', category: 'AFTER THE CONVERSATION', description: 'Generate a transcript-grounded summary or ask questions about finalized meeting phrases.' },
] as const
type ProductId = typeof products[number]['id']

function canUseWebGL() {
  try {
    if (!('WebGLRenderingContext' in window)) return false
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2') || canvas.getContext('webgl')
    if (!context) return false
    context.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch { return false }
}

function TranslationDemo() {
  const [source, setSource] = useState<Language>('en')
  const [target, setTarget] = useState<Language>('hi')
  const [result, setResult] = useState<{ source: Language; target: Language } | null>(null)
  return <div className="demo-card">
    <div className="demo-topline"><span className="status-dot" /> INTERACTIVE EXAMPLE <span className="demo-simulated">SIMULATED · NO LIVE AUDIO</span></div>
    <div className="demo-selectors">
      <label>FROM <select aria-label="Source language" value={source} onChange={event => { setSource(event.target.value as Language); setResult(null) }}>{Object.entries(examples).map(([code, item]) => <option key={code} value={code}>{item.name}</option>)}</select></label>
      <button className="swap-button" type="button" aria-label="Swap languages" onClick={() => { setSource(target); setTarget(source); setResult(null) }}>⇄</button>
      <label>TO <select aria-label="Target language" value={target} onChange={event => { setTarget(event.target.value as Language); setResult(null) }}>{Object.entries(examples).map(([code, item]) => <option key={code} value={code}>{item.name}</option>)}</select></label>
    </div>
    <div className="demo-phrase"><span>ORIGINAL · {examples[source].name}</span><p lang={source}>{examples[source].text}</p></div>
    <div className="demo-phrase translated"><span>TRANSLATION · {examples[target].name}</span><p lang={result?.target ?? target}>{result ? examples[result.target].text : 'Select Translate example to preview'}</p></div>
    <button className="button button-primary demo-action" type="button" onClick={() => setResult({ source, target })}>Translate example <span aria-hidden="true">↗</span></button>
    <p className="demo-note">Curated example text. Actual translation requires the TalkBuddy app and configured providers.</p>
  </div>
}

function ProductPreview({ product, launchPath }: { product: ProductId; launchPath: string }) {
  const selected = products.find(item => item.id === product)!
  return <div id="product-panel" className="product-detail" role="tabpanel" aria-labelledby={`tab-${product}`}>
    <div className={`product-visual product-visual-${product}`} aria-hidden="true">
      {product === 'browser' && <div className="product-window"><div className="product-window-bar"><i /><i /><i /><span>talkbuddy.app / meeting</span></div><div className="product-window-content"><div className="preview-status"><b /> LIVE INTERPRETATION <span>English → Hindi</span></div><div className="preview-caption"><small>ORIGINAL</small><strong>Let's make this available to everyone.</strong></div><div className="preview-caption translated"><small>TRANSLATED</small><strong>आइए इसे सभी के लिए उपलब्ध बनाएं।</strong></div><div className="preview-wave"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div></div></div>}
      {product === 'desktop' && <div className="product-window desktop-window"><div className="product-window-bar"><i /><i /><i /><span>TalkBuddy Desktop</span></div><div className="product-window-content"><div className="preview-status"><b /> LISTENING <span>System audio</span></div><div className="desktop-preview-wave"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div><div className="desktop-preview-controls"><span>Pause</span><span>Stop</span><span>Floating captions on</span></div></div></div>}
      {product === 'widget' && <div className="widget-preview"><div className="widget-preview-caption"><small>ENGLISH → HINDI</small><strong>We're ready to begin.</strong><span>हम शुरू करने के लिए तैयार हैं।</span></div><div className="widget-preview-pill"><b /><i /><i /><i /><i /><i /><span>Listening</span><small>Ⅱ</small></div></div>}
      {product === 'intelligence' && <div className="product-window intelligence-window"><div className="product-window-bar"><i /><i /><i /><span>Meeting Intelligence</span></div><div className="product-window-content"><div className="intelligence-preview-heading">Meeting summary <span>4 phrases reviewed</span></div><div className="intelligence-preview-row"><small>01</small><span>Discussion points and decisions grounded in final captions</span></div><div className="intelligence-preview-row"><small>02</small><span>Action items with source phrase references</span></div><div className="intelligence-preview-foot">Ask a question about this meeting <span>↗</span></div></div></div>}
    </div>
    <div className="product-description"><span className="product-detail-label">{selected.category}</span><h3>{selected.name}</h3><p>{selected.description}</p><Link to={launchPath} className="text-link">Open TalkBuddy <span aria-hidden="true">↗</span></Link></div>
  </div>
}

export function ImmersiveLandingPage() {
  const { user } = useAuth()
  const { hash } = useLocation()
  const launchPath = user ? '/dashboard' : '/login'
  const root = useRef<HTMLDivElement>(null)
  const processVisual = useRef<HTMLDivElement>(null)
  const globeVisual = useRef<HTMLDivElement>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const globeRotation = useRef(0)
  const stages = useRef<ScenePhases>({ hero: 1, process: 0, globe: 0, demo: 0, product: 0, final: 0, processProgress: 0 })
  const [activeProduct, setActiveProduct] = useState<ProductId>('browser')
  const [menuOpen, setMenuOpen] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [webglAvailable, setWebglAvailable] = useState(canUseWebGL)
  const [sceneVisible, setSceneVisible] = useState(() => document.visibilityState === 'visible')
  const [heroVisible, setHeroVisible] = useState(() => document.visibilityState === 'visible')
  const [activeScene, setActiveScene] = useState('hero')

  useEffect(() => {
    const sync = () => {
      setSceneVisible(document.visibilityState === 'visible' && (stages.current.process > 0.02 || stages.current.globe > 0.02))
      setHeroVisible(document.visibilityState === 'visible' && stages.current.hero > 0.02)
    }
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [])

  useEffect(() => {
    if (!hash) return
    const frame = window.requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView?.())
    return () => window.cancelAnimationFrame(frame)
  }, [hash])

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReducedMotion(query.matches)
    sync(); query.addEventListener('change', sync)
    const onPointer = (event: PointerEvent) => { pointer.current = { x: event.clientX / window.innerWidth * 2 - 1, y: 1 - event.clientY / window.innerHeight * 2 } }
    window.addEventListener('pointermove', onPointer, { passive: true })
    return () => { query.removeEventListener('change', sync); window.removeEventListener('pointermove', onPointer) }
  }, [])

  useLayoutEffect(() => {
    if (!root.current) return
    const sectionNodes = {
      hero: root.current.querySelector('#top'),
      process: root.current.querySelector('#how-it-works'),
      globe: root.current.querySelector('#features'),
      demo: root.current.querySelector('#demo'),
      product: root.current.querySelector('#showcase'),
      final: root.current.querySelector('.final-section'),
    }
    const updateStages = () => {
      const center = window.innerHeight * 0.52
      const fade = Math.max(105, window.innerHeight * 0.16)
      const smooth = (value: number) => {
        const t = Math.max(0, Math.min(1, (value + fade) / (2 * fade)))
        return t * t * (3 - 2 * t)
      }
      const weight = (element: Element | null) => {
        const rect = element?.getBoundingClientRect()
        return rect ? smooth(center - rect.top) * (1 - smooth(center - rect.bottom)) : 0
      }
      const weights = {
        hero: weight(sectionNodes.hero), process: weight(sectionNodes.process), globe: weight(sectionNodes.globe),
        demo: weight(sectionNodes.demo), product: weight(sectionNodes.product), final: weight(sectionNodes.final),
      }
      const processRect = sectionNodes.process?.getBoundingClientRect()
      stages.current = { ...weights, processProgress: processRect
        ? Math.max(0, Math.min(1, (center - processRect.top) / processRect.height)) : 0 }
      const dominant = Object.entries(weights).reduce((best, [name, value]) => value > best.value ? { name, value } : best, { name: 'none', value: 0 })
      setActiveScene(dominant.name)
      setSceneVisible(document.visibilityState === 'visible' && (weights.process > 0.02 || weights.globe > 0.02))
      setHeroVisible(document.visibilityState === 'visible' && weights.hero > 0.02)
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) window.dispatchEvent(new Event('talkbuddy:scene-update'))
    }
    const context = gsap.context(() => {
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach(element => {
          gsap.fromTo(element, { opacity: 0, y: 28 }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: element, start: 'top 88%', once: true } })
        })
      }
    }, root)
    updateStages()
    window.addEventListener('scroll', updateStages, { passive: true })
    window.addEventListener('resize', updateStages)
    return () => { window.removeEventListener('scroll', updateStages); window.removeEventListener('resize', updateStages); context.revert() }
  }, [])

  return <div ref={root} className="site intro-site" data-active-scene={activeScene}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <div className="scene-layer" data-render-active={sceneVisible} data-active-scene={activeScene} aria-hidden="true">{webglAvailable ? <Suspense fallback={<div className="static-scene" />}><Scene stages={stages} pointer={pointer} globeRotation={globeRotation} reducedMotion={reducedMotion} renderActive={sceneVisible} processVisual={processVisual} globeVisual={globeVisual} onContextLost={() => setWebglAvailable(false)} /></Suspense> : <div className="static-scene" />}</div>
    <header className="site-header"><nav className="nav-container" aria-label="Main navigation">
      <a className="wordmark" href="#top" aria-label="TalkBuddy home"><BrandMark /><span>TalkBuddy</span></a>
      <button className="mobile-menu-button" type="button" aria-label="Toggle menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? 'Close' : 'Menu'} <span aria-hidden="true">{menuOpen ? '×' : '☰'}</span></button>
      <div className={`nav-links${menuOpen ? ' is-open' : ''}`}>
        <a href="#features" onClick={() => setMenuOpen(false)}>Features</a><a href="#how-it-works" onClick={() => setMenuOpen(false)}>How It Works</a><Link to="/docs" onClick={() => setMenuOpen(false)}>Documentation</Link>
      </div>
      <Link className="nav-launch" to={launchPath}>{user ? 'Open Workspace' : 'Launch App'} <span aria-hidden="true">↗</span></Link>
    </nav></header>
    <main id="main-content">
      <section id="top" className="page-section hero-section" aria-labelledby="hero-title"><div className="section-inner hero-inner"><div className="hero-content" data-reveal>
        <p className="eyebrow">THE WORLD, IN CONVERSATION</p>
        <h1 id="hero-title">Different languages.<br /><em>One conversation.</em></h1>
        <p className="hero-lead">Translation that moves with you. Understand meetings, media and conversations across languages, wherever they happen.</p>
        <div className="button-row"><Link className="button button-primary" to={launchPath}>{user ? 'Open Workspace' : 'Try TalkBuddy'} <span aria-hidden="true">↗</span></Link><a className="button button-ghost" href="#features">Explore the experience <span aria-hidden="true">↓</span></a></div>
        <p className="hero-footnote">Microphone · Browser tab · Windows desktop</p>
      </div><div className="hero-visual" data-render-active={heroVisible} aria-hidden="true">{webglAvailable ? <Suspense fallback={<BrandMark className="hero-static-mark" />}><HeroWaveform pointer={pointer} reducedMotion={reducedMotion} renderActive={heroVisible} onContextLost={() => setWebglAvailable(false)} /></Suspense> : <BrandMark className="hero-static-mark" />}</div></div><a className="scroll-cue" href="#how-it-works">SCROLL TO EXPLORE <span aria-hidden="true">↓</span></a></section>
      <section id="how-it-works" className="page-section process-section" aria-labelledby="process-title"><div className="section-inner"><div className="process-intro"><div className="section-heading" data-reveal><p className="eyebrow">01 / THE EXPERIENCE</p><h2 id="process-title">From sound to <em>understanding.</em></h2><p>Follow a phrase through TalkBuddy’s interpretation flow. Scroll forward or backward to explore each stage.</p></div><div className="process-visual" ref={processVisual} aria-hidden="true">{!webglAvailable && <div className="pipeline-fallback"><i /><i /><i /></div>}<div className="process-flow"><span>Capture</span><span>Translate</span><span>Express</span></div></div></div>
        <div className="process-grid">
          <article className="process-card" data-reveal><span className="card-index">01 — CAPTURE</span><div className="process-icon" aria-hidden="true">◉</div><h3>Speech recognition</h3><p>TalkBuddy captures speech with explicit permission, finds phrase boundaries and transcribes finalized audio.</p></article>
          <article className="process-card" data-reveal><span className="card-index">02 — UNDERSTAND</span><div className="process-icon" aria-hidden="true">⌁</div><h3>Translation</h3><p>Recognized words become translated captions while the original phrase remains visible for context.</p></article>
          <article className="process-card" data-reveal><span className="card-index">03 — EXPRESS</span><div className="process-icon" aria-hidden="true">◌</div><h3>Voice & captions</h3><p>Hear translated speech when a compatible voice is available, or stay in captions-only mode.</p></article>
        </div></div></section>
      <section id="features" className="page-section global-section" aria-labelledby="global-title"><div className="section-inner global-inner"><div className="global-copy" data-reveal><p className="eyebrow">02 / GLOBAL COMMUNICATION</p><h2 id="global-title">One world.<br /><em>More voices.</em></h2><p>English, हिन्दी, 日本語, Français and more. Follow ideas across borders without losing the original conversation.</p><div className="globe-controls" aria-label="Rotate globe"><button type="button" onClick={() => { globeRotation.current -= 0.55; window.dispatchEvent(new Event('talkbuddy:scene-update')) }} aria-label="Rotate globe left">←</button><button type="button" onClick={() => { globeRotation.current += 0.55; window.dispatchEvent(new Event('talkbuddy:scene-update')) }} aria-label="Rotate globe right">→</button></div></div><div className="globe-visual" ref={globeVisual} aria-hidden="true">{!webglAvailable && <div className="globe-fallback" />}</div></div></section>
      <section id="demo" className="page-section demo-section" aria-labelledby="demo-title"><div className="section-inner demo-layout"><div className="demo-copy" data-reveal><p className="eyebrow">03 / SEE THE POSSIBILITIES</p><h2 id="demo-title">Meaning, made <em>visible.</em></h2><p>Explore a curated phrase in four languages. This demonstration is local and simulated; no microphone, account or AI request is used.</p></div><TranslationDemo /></div></section>
      <section id="showcase" className="page-section showcase-section" aria-labelledby="showcase-title"><div className="section-inner"><div className="section-heading" data-reveal><p className="eyebrow">04 / YOUR WORKSPACE</p><h2 id="showcase-title">Made for every <em>moment.</em></h2><p>Move from a browser tab to the Windows companion, then bring the useful parts of the conversation forward.</p></div><div className="showcase-layout"><div className="product-list" role="tablist" aria-label="Explore TalkBuddy products">{products.map(product => <button key={product.id} id={`tab-${product.id}`} role="tab" aria-selected={activeProduct === product.id} aria-controls="product-panel" className={`product-tab${activeProduct === product.id ? ' active' : ''}`} onClick={() => setActiveProduct(product.id)} type="button"><span>{product.number} / {product.category}</span><strong>{product.name}</strong><span className="product-arrow" aria-hidden="true">↗</span></button>)}</div><ProductPreview product={activeProduct} launchPath={launchPath} /></div></div></section>
      <section className="page-section final-section" aria-labelledby="final-title"><div className="section-inner final-content" data-reveal><p className="eyebrow">A BETTER WAY TO CONNECT</p><h2 id="final-title">Every voice deserves<br /><em>to be understood.</em></h2><p>Bring your next conversation a little closer.</p><Link className="button button-primary" to={launchPath}>Launch TalkBuddy <span aria-hidden="true">↗</span></Link></div></section>
    </main>
    <footer className="site-footer"><a className="wordmark" href="#top"><BrandMark /><span>TalkBuddy</span></a><span>Different languages. One conversation.</span><div><Link to="/docs">Documentation</Link><Link to={launchPath}>{user ? "Open Workspace" : "Launch App"}</Link></div></footer>
  </div>
}
