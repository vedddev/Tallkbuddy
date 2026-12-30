import { lazy, Suspense, useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { ArrowLeftRight, Captions, Menu, Volume2, X } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { BrandMark } from './BrandMark'
import compactCaptionsUrl from './assets/captions-compact.webp'
import { drawCall, drawCaptions, loadCaptionImages, SCREEN_HEIGHT, SCREEN_WIDTH, type CaptionStep } from './callScreen'
import { landingLanguage, landingLanguages, type LanguageCode } from './languages'
import type { StoryPosition } from './Scene'
import './landing.css'

const LaptopCanvas = lazy(() => import('./Scene').then((module) => ({ default: module.LaptopCanvas })))

const captionSteps: readonly CaptionStep[] = ['listening', 'working', 'translated']

const guides = [
  ['Getting started', '/docs/getting-started'], ['Live meetings', '/docs/live-meeting'],
  ['Microphone', '/docs/microphone-translation'], ['Windows companion', '/docs/native-helper'],
] as const
const reference = [
  ['Supported languages', '/docs/supported-languages'], ['Privacy and security', '/docs/privacy-security'],
  ['Troubleshooting', '/docs/troubleshooting'], ['Changelog', '/docs/changelog'],
] as const

function canUseWebGL() {
  try {
    if (!('WebGLRenderingContext' in window)) return false
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2')
    if (!context) return false
    context.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch { return false }
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduced(query.matches)
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])
  return reduced
}

/** True while the element is on screen and the tab is visible, so hidden scenes cost nothing. */
function useOnScreen<T extends Element>(initial: boolean) {
  const element = useRef<T>(null)
  const [onScreen, setOnScreen] = useState(initial)
  useEffect(() => {
    if (!element.current || !('IntersectionObserver' in window)) return
    let intersecting = initial
    const sync = () => setOnScreen(intersecting && document.visibilityState === 'visible')
    const observer = new IntersectionObserver((entries) => { intersecting = entries[entries.length - 1].isIntersecting; sync() })
    observer.observe(element.current)
    document.addEventListener('visibilitychange', sync)
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', sync) }
  }, [initial])
  return [element, onScreen] as const
}

function Header({ launchPath, signedIn }: { launchPath: string; signedIn: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const close = () => setMenuOpen(false)
  return <header className="lp-header"><nav className="lp-wrap lp-nav" aria-label="Main navigation">
    <a className="lp-wordmark" href="#top"><span><BrandMark /></span>TalkBuddy</a>
    <div id="lp-menu" className={`lp-links${menuOpen ? ' is-open' : ''}`}>
      <a href="#how-it-works" onClick={close}>How it works</a>
      <a href="#languages" onClick={close}>Languages</a>
      <a href="#features" onClick={close}>Features</a>
      <Link to="/docs" onClick={close}>Documentation</Link>
    </div>
    <Link className="lp-button lp-button-small" to={launchPath}>{signedIn ? 'Open Workspace' : 'Sign in'}</Link>
    <button className="lp-menu-button" type="button" aria-label="Toggle menu" aria-expanded={menuOpen} aria-controls="lp-menu" onClick={() => setMenuOpen(!menuOpen)}>
      {menuOpen ? <X size={22} /> : <Menu size={22} />}
    </button>
  </nav></header>
}

/** The same call without 3D, for browsers that cannot draw it. */
function FlatScreen({ step }: { step: CaptionStep }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let active = true
    void loadCaptionImages().then((images) => {
      const context = active && canvas.current?.getContext('2d')
      if (!context) return
      drawCall(context)
      drawCaptions(context, images, step)
    }).catch(() => undefined)
    return () => { active = false }
  }, [step])
  return <canvas ref={canvas} className="lp-flat-screen" width={SCREEN_WIDTH} height={SCREEN_HEIGHT} />
}

/** Follows scrolling through the hero and the three steps. */
function useStory(story: RefObject<HTMLDivElement | null>) {
  const position = useRef<StoryPosition>({ progress: 0, copyBottom: 0 })
  const [active, setActive] = useState(0)
  useEffect(() => {
    const element = story.current
    if (!element) return
    const measure = () => {
      const [stage, copy] = [element.querySelector<HTMLElement>('.lp-stage')!, element.querySelector<HTMLElement>('.lp-hero-copy')!]
      const steps = [...element.querySelectorAll<HTMLElement>('.lp-step')]
      const middle = stage.getBoundingClientRect().top + stage.offsetHeight / 2
      const centers = [element.getBoundingClientRect().top + stage.offsetHeight / 2, ...steps.map((step) => { const box = step.getBoundingClientRect(); return box.top + box.height / 2 })]
      let progress = 0
      for (let index = 1; index < centers.length; index++) {
        const from = centers[index - 1], to = centers[index]
        if (to > from) progress = Math.max(progress, index - 1 + Math.min(1, Math.max(0, (middle - from) / (to - from))))
        if (middle < to) break
      }
      position.current = { progress, copyBottom: copy.offsetTop + copy.offsetHeight }
      setActive(Math.round(progress))
    }
    measure()
    window.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    void document.fonts?.ready.then(measure)
    return () => { window.removeEventListener('scroll', measure); window.removeEventListener('resize', measure) }
  }, [story])
  return [position, active] as const
}

function Story({ launchPath, signedIn }: { launchPath: string; signedIn: boolean }) {
  const story = useRef<HTMLDivElement>(null)
  const [stage, onScreen] = useOnScreen<HTMLDivElement>(true)
  const [position, active] = useStory(story)
  const reducedMotion = useReducedMotion()
  const [webgl, setWebgl] = useState(canUseWebGL)
  const [ready, setReady] = useState(false)
  const [example, setExample] = useState<CaptionStep>('translated')

  // In the hero the call carries on by itself; each step below then holds its own moment.
  useEffect(() => {
    if (active !== 0 || !onScreen || reducedMotion) { setExample('translated'); return }
    const timer = window.setTimeout(() => setExample(captionSteps[(captionSteps.indexOf(example) + 1) % 3]), example === 'translated' ? 5200 : 1900)
    return () => window.clearTimeout(timer)
  }, [active, example, onScreen, reducedMotion])
  const step = active === 0 ? example : captionSteps[active - 1]
  const onReady = useCallback(() => setReady(true), [])
  const onContextLost = useCallback(() => setWebgl(false), [])

  return <div ref={story} className="lp-story" data-webgl={webgl}>
    <div ref={stage} className="lp-stage" data-render-active={onScreen} data-step={step} data-active={active} data-ready={ready || !webgl}
      role="img" aria-label="A laptop on a video call. The TalkBuddy caption window shows German speech and its English translation.">
      {webgl ? <Suspense fallback={null}><LaptopCanvas step={step} story={position} reducedMotion={reducedMotion} renderActive={onScreen} onReady={onReady} onContextLost={onContextLost} /></Suspense>
        : <FlatScreen step={step} />}
    </div>
    <div className="lp-story-copy">
      <section id="top" className="lp-hero lp-wrap" aria-labelledby="lp-title"><div className="lp-hero-copy">
        <h1 id="lp-title"><span>Different languages.</span> <span>One conversation.</span></h1>
        <p>Live captions and translation for calls, videos and people in the room. Read along in ten languages while everyone speaks their own.</p>
        <div className="lp-actions">
          <Link className="lp-button" to={launchPath}>{signedIn ? 'Open Workspace' : 'Try TalkBuddy'}</Link>
          <a className="lp-button lp-button-plain" href="#how-it-works">See how it works</a>
        </div>
        {!signedIn && <p className="lp-small">TalkBuddy is in private beta. New accounts are by invitation.</p>}
      </div></section>
      <section id="how-it-works" className="lp-wrap" aria-labelledby="lp-how">
        <h2 id="lp-how" className="lp-hidden">How it works</h2>
        <ol>
          <li className="lp-step" data-current={active === 1}><div>
            <h3>Press Start and carry on with the call</h3>
            <p>Choose your microphone, a browser tab or the sound your PC is playing. Nothing is captured until you press Start.</p>
          </div></li>
          <li className="lp-step" data-current={active === 2}><div>
            <h3>It waits for the whole phrase</h3>
            <p>TalkBuddy listens for the pause at the end of a phrase before translating, so sentences aren’t cut in half.</p>
          </div></li>
          <li className="lp-step" data-current={active === 3}><div>
            <h3>Read both versions together</h3>
            <p>The original stays next to the translation, so you can check a name, a date or a number for yourself.</p>
          </div></li>
        </ol>
      </section>
    </div>
  </div>
}

function Languages() {
  const [source, setSource] = useState<LanguageCode>('en')
  const [target, setTarget] = useState<LanguageCode>('hi')
  const from = landingLanguage(source), to = landingLanguage(target)
  return <section id="languages" className="lp-section lp-languages" aria-labelledby="lp-languages"><div className="lp-wrap">
    <div className="lp-lead">
      <h2 id="lp-languages">Ten languages, in any direction</h2>
      <p>Pick a language to read the sentence in it. This example is simulated; no microphone, account or AI request is used.</p>
    </div>
    <div className="lp-choices">
      <div className="lp-translator">
        <div className="lp-pane">
          <label className="lp-pane-label">Spoken in<select aria-label="Source language" value={source} onChange={(event) => setSource(event.target.value as LanguageCode)}>
            {landingLanguages.map((language) => <option key={language.code} value={language.code}>{language.name}</option>)}
          </select></label>
          <p lang={source}>{from.sample}</p>
        </div>
        <button className="lp-swap" type="button" aria-label="Swap languages" onClick={() => { setSource(target); setTarget(source) }}><ArrowLeftRight size={20} /></button>
        <div className="lp-pane lp-pane-out" aria-live="polite">
          <p className="lp-pane-label">Read in {to.name}</p>
          <p lang={target} className="lp-translation">{to.sample}</p>
        </div>
      </div>
      <fieldset><legend className="lp-hidden">Read in</legend><div>{landingLanguages.map((language) => <label key={language.code}>
        <input type="radio" name="lp-target" value={language.code} aria-label={language.name} checked={language.code === target} onChange={() => setTarget(language.code)} />
        <span lang={language.code}>{language.nativeName}</span>
      </label>)}</div></fieldset>
    </div>
  </div></section>
}

const transcript = [
  ['10:02:14', 'Der Liefertermin ist jetzt der 14. März.', 'The delivery date is now 14 March.'],
  ['10:02:31', 'Wer informiert das Lager?', 'Who will tell the warehouse?'],
  ['10:02:38', 'Das übernehme ich.', 'I’ll take care of that.'],
] as const

function PhraseColumn({ title, language, code, column }: { title: string; language: string; code: string; column: 1 | 2 }) {
  return <div className="lp-phrases">
    <p className="lp-phrases-title">{column === 1 ? <Captions size={17} /> : <Volume2 size={17} />}{title}<span>{language}</span></p>
    <ul>{transcript.map((row, index) => <li key={row[0]}><small>Completed phrase {index + 1}<time>Received {row[0]}</time></small><p lang={code}>{row[column]}</p></li>)}</ul>
  </div>
}

function Features() {
  return <section id="features" className="lp-section lp-features" aria-labelledby="lp-features"><div className="lp-wrap">
    <h2 id="lp-features">For calls, videos and the notes afterwards</h2>

    <div className="lp-tiles">
      <article className="lp-tile lp-tile-meeting">
        <div className="lp-feature-copy">
          <h3>Follow a meeting in your browser</h3>
          <p>Share the tab with its sound turned on and both sides of the transcript fill in, phrase by phrase. Only you see it; nothing is sent to the other people on the call.</p>
          <Link to="/docs/live-meeting">Live meetings guide</Link>
        </div>
        <div className="lp-ui lp-ui-split" role="group" aria-label="Example transcript">
          <PhraseColumn title="Original speech" language="German" code="de" column={1} />
          <PhraseColumn title="Translated speech" language="English" code="en" column={2} />
        </div>
      </article>
      <article className="lp-tile lp-tile-terms">
        <div className="lp-ui"><table>
          <thead><tr><th scope="col">Source term</th><th scope="col">Preferred translation</th><th scope="col">Languages</th></tr></thead>
          <tbody>
            <tr><td lang="de">Lager</td><td>warehouse</td><td>German → English</td></tr>
            <tr><td>sprint review</td><td lang="hi">स्प्रिंट रिव्यू</td><td>English → Hindi</td></tr>
            <tr><td>Bracket L2</td><td>Bracket L2</td><td>Any</td></tr>
          </tbody>
        </table></div>
        <div className="lp-feature-copy">
          <h3>Get your own terms right</h3>
          <p>Add product names and technical words with the translation you prefer. TalkBuddy uses them as guidance when it translates.</p>
          <Link to="/docs/personal-glossary">Glossary guide</Link>
        </div>
      </article>
      <article className="lp-tile lp-tile-ask">
        <div className="lp-ask">
          <p className="lp-question">What is the new delivery date?</p>
          <div className="lp-answer"><p>The delivery date is now 14 March.</p><small>Supporting phrases: 1</small></div>
        </div>
        <div className="lp-feature-copy">
          <h3>Ask about what was said</h3>
          <p>Get a summary, or ask a question about the transcript. Answers point to the phrases they came from where possible, so you can check them.</p>
          <Link to="/docs/meeting-intelligence">Meeting intelligence guide</Link>
        </div>
      </article>
      <article className="lp-tile lp-companion">
        <div className="lp-feature-copy">
          <h3>Keep captions over any window</h3>
          <p>The Windows companion floats above your other apps, and folds down to a small bar when you only need the controls. It’s optional, and there is no public installer yet.</p>
          <Link to="/docs/floating-widget">Floating captions guide</Link>
        </div>
        <img src={compactCaptionsUrl} width={420} height={84} loading="lazy" alt="The companion as a small bar with a timer, pause and stop buttons" />
      </article>
    </div>
  </div></section>
}

/** A quiet line, speech, then quiet again: audio only leaves the device in the middle third. */
const trackBars = Array.from({ length: 90 }, (_, index) => {
  const speaking = index >= 30 && index < 60
  const height = speaking ? 12 + 30 * Math.abs(Math.sin(index * 0.9) * Math.cos(index * 0.37)) : 2
  return { x: index * 10 + 5, height, speaking }
})

function Privacy() {
  return <section className="lp-section lp-privacy" aria-labelledby="lp-privacy"><div className="lp-wrap">
    <div className="lp-lead"><h2 id="lp-privacy">Where your audio goes</h2><Link to="/docs/privacy-security">Privacy and security</Link></div>
    <svg className="lp-track" viewBox="0 0 900 90" preserveAspectRatio="none" aria-hidden="true">
      {trackBars.map(({ x, height, speaking }) => <line key={x} x1={x} x2={x} y1={45 - height} y2={45 + height} className={speaking ? 'is-speaking' : undefined} />)}
    </svg>
    <dl>
      <div><dt>Before you press Start</dt><dd>Nothing is captured. Your browser asks for permission too, and Stop releases the microphone or tab.</dd></div>
      <div><dt>While you’re listening</dt><dd>Each finished phrase goes to AI providers to be transcribed and translated. Don’t use TalkBuddy for conversations that can’t leave your organisation.</dd></div>
      <div><dt>After you stop</dt><dd>History is off by default. If you turn it on, transcripts are saved to your account and you can delete them.</dd></div>
    </dl>
  </div></section>
}

export function ImmersiveLandingPage() {
  const { user } = useAuth()
  const { hash } = useLocation()
  const signedIn = Boolean(user)
  const launchPath = signedIn ? '/dashboard' : '/login'

  useEffect(() => {
    if (!hash) return
    const frame = window.requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView?.())
    return () => window.cancelAnimationFrame(frame)
  }, [hash])

  return <div className="landing">
    <a className="lp-skip" href="#main-content">Skip to content</a>
    <Header launchPath={launchPath} signedIn={signedIn} />
    <main id="main-content">
      <Story launchPath={launchPath} signedIn={signedIn} />
      <Languages />
      <Features />
      <Privacy />
    </main>
    <footer className="lp-footer"><div className="lp-wrap">
      <div className="lp-footer-lead">
        <h2>{signedIn ? 'Your workspace is ready' : 'Have an account or an invitation?'}</h2>
        <Link className="lp-button" to={launchPath}>{signedIn ? 'Go to your dashboard' : 'Sign in to TalkBuddy'}</Link>
      </div>
      <div className="lp-footer-links">
        <a className="lp-wordmark" href="#top"><span><BrandMark /></span>TalkBuddy</a>
        <nav aria-label="Guides"><h3>Guides</h3>{guides.map(([label, to]) => <Link key={to} to={to}>{label}</Link>)}</nav>
        <nav aria-label="Reference"><h3>Reference</h3>{reference.map(([label, to]) => <Link key={to} to={to}>{label}</Link>)}</nav>
      </div>
    </div></footer>
  </div>
}
