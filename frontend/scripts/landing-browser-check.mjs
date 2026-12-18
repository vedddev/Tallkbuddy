import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const candidates = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
]
const browser = candidates.find(existsSync)
if (!browser) throw new Error('Chrome or Edge is not installed in a known location')
const webgl = process.env.BROWSER_WEBGL === '1'
const profile = join(process.cwd(), '.browser-test-profile')
mkdirSync(profile, { recursive: true })
const port = 9230
const child = spawn(browser, [
  '--headless=new', '--no-sandbox', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  ...(webgl ? ['--enable-webgl'] : ['--disable-gpu', '--disable-webgl']),
  '--remote-allow-origins=*', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
let browserErrors = ''
child.stderr.on('data', chunk => { browserErrors = (browserErrors + chunk.toString()).slice(-3000) })
let socket
let sequence = 0
const pending = new Map()
const errors = []
let authenticated = false
try {
  let pages
  for (let attempt = 0; attempt < 240; attempt++) {
    try {
      pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      if (pages.some(page => page.type === 'page')) break
    } catch { /* Edge is starting. */ }
    await delay(250)
  }
  const target = pages?.find(page => page.type === 'page')
  if (!target) throw new Error(`DevTools page target did not start. Edge diagnostics: ${browserErrors}`)
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  socket.onmessage = event => {
    const message = JSON.parse(event.data)
    if (message.method === 'Fetch.requestPaused') {
      const body = authenticated
        ? { id: 'browser-check-user', name: 'Browser Check', email: 'browser-check@example.invalid', is_active: true, email_verified: false, created_at: '2026-01-01T00:00:00Z' }
        : { detail: 'Not authenticated' }
      void command('Fetch.fulfillRequest', {
        requestId: message.params.requestId,
        responseCode: authenticated ? 200 : 401,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: Buffer.from(JSON.stringify(body)).toString('base64'),
      }).catch(error => errors.push(String(error)))
      return
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text)
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id)
      pending.delete(message.id)
      message.error ? reject(new Error(message.error.message)) : resolve(message.result)
    }
  }
  socket.onclose = () => {
    for (const { reject } of pending.values()) reject(new Error('Browser DevTools connection closed'))
    pending.clear()
  }
  function command(method, params = {}) {
    const id = ++sequence
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params }))
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error(`Timeout: ${method}. Browser diagnostics: ${browserErrors}`)) } }, 15000)
    })
  }
  async function evaluate(expression) {
    const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
    return result.result.value
  }
  async function waitFor(expression, timeoutMs = 15000) {
    const until = Date.now() + timeoutMs
    while (Date.now() < until) {
      try { if (await evaluate(expression)) return true } catch { /* Navigation is in progress. */ }
      await delay(250)
    }
    return false
  }
  const assert = (condition, label) => { if (!condition) throw new Error(label); console.log('PASS', label) }
  async function capture(name) {
    const screenshot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    const directory = join(process.cwd(), 'previews', 'redesign-after', webgl ? 'webgl' : 'fallback')
    const output = join(directory, name)
    mkdirSync(directory, { recursive: true })
    writeFileSync(output, Buffer.from(screenshot.data, 'base64'))
    console.log('Screenshot:', output)
  }
  await command('Runtime.enable')
  await command('Page.enable')
  await command('Performance.enable')
  // Repeatable signed-out browser checks without a live account or backend.
  await command('Fetch.enable', { patterns: [{ urlPattern: '*://127.0.0.1:5173/api/auth/me*', requestStage: 'Request' }] })
  await command('Page.navigate', { url: 'http://127.0.0.1:5173/' })
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  const heroReady = await waitFor(`document.querySelector('h1')?.textContent.includes('Different languages.')`, 60000)
  if (!heroReady) console.log('Hero diagnostics:', await evaluate(`({url:location.href,ready:document.readyState,text:document.body?.innerText?.slice(0,400)})`), errors, browserErrors)
  assert(heroReady, 'hero renders')
  assert(await waitFor(webgl ? `!!document.querySelector('.intro-site canvas')` : `!!document.querySelector('.intro-site .static-scene')`), webgl ? 'WebGL canvas renders' : 'WebGL-unavailable fallback renders')
  if (webgl) {
    const renderer = await evaluate(`(() => { const gl = document.querySelector('canvas')?.getContext('webgl2'); if (!gl || gl.isContextLost()) return null; const info = gl.getExtension('WEBGL_debug_renderer_info'); return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) })()`)
    assert(Boolean(renderer), 'WebGL context remains active')
    console.log('WebGL renderer:', renderer)
    const cadence = await evaluate(`new Promise(resolve => { let first = 0, frames = 0; function tick(time) { if (!first) first = time; frames++; if (time - first >= 2000) resolve({ frames, seconds: (time - first) / 1000, fps: frames / ((time - first) / 1000) }); else requestAnimationFrame(tick) } requestAnimationFrame(tick) })`)
    console.log('Headless browser animation-frame cadence (not GPU frame time):', cadence)
  }
  assert(await evaluate(`document.querySelector('.nav-launch')?.getAttribute('href') === '/login'`), 'signed-out launch link opens local login')
  assert(await evaluate(`[...document.querySelectorAll('a[href^="#"]')].every(link => document.querySelector(link.getAttribute('href'))) `), 'all in-page navigation targets exist')
  assert(await evaluate(`[...document.querySelectorAll('.intro-site a')].filter(link => /Documentation/.test(link.textContent)).every(link => link.getAttribute('href') === '/docs')`), 'documentation links use the local route')
  await evaluate(`document.querySelector('a[href="#features"]').click()`)
  assert(await waitFor(`location.hash === '#features' && scrollY > 500`), 'anchor navigation scrolls')
  const down = await evaluate('scrollY')
  await evaluate(`window.scrollTo({top: 0, behavior: 'instant'})`)
  await delay(450)
  assert(await evaluate('scrollY') < down, 'reverse scroll works')
  await evaluate(`new Promise(resolve => { let step = 0; const tick = () => { window.scrollTo({top: step * 90, behavior: 'instant'}); if (++step < 10) requestAnimationFrame(tick); else resolve(true) }; requestAnimationFrame(tick) })`)
  assert(await evaluate(`document.querySelector('.intro-site')?.dataset.activeScene === 'process'`), 'slow scroll selects the process scene')
  await evaluate(`document.querySelector('.final-section').scrollIntoView({behavior:'instant',block:'center'})`)
  assert(await waitFor(`document.querySelector('.intro-site')?.dataset.activeScene === 'final'`), 'fast scroll selects the final scene without stale actors')
  await evaluate(`window.scrollTo({top:0,behavior:'instant'})`)
  assert(await waitFor(`document.querySelector('.intro-site')?.dataset.activeScene === 'hero'`), 'reverse scroll restores the hero scene')
  await capture('interactive-hero.png')
  if (webgl) {
    await command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 8, y: 430 })
    await delay(1000)
    await capture('hero-pointer-left.png')
    await command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1200, y: 430 })
    await delay(1000)
    await capture('hero-pointer-right.png')
  }
  await evaluate(`document.querySelector('#features').scrollIntoView({behavior:'instant'})`)
  if (webgl) assert(await waitFor(`[...document.querySelectorAll('.globe-word')].filter(label => Number(label.style.opacity) > .12 && getComputedStyle(label).visibility !== 'hidden').length >= 5`), 'globe greetings become visible after scene activation')
  assert(await evaluate(`(() => { const header = document.querySelector('.site-header'); const rect = header.getBoundingClientRect(); const brand = header.querySelector('.wordmark').getBoundingClientRect(); return Math.abs(rect.top) < 1 && rect.bottom > 60 && brand.top >= 0 && brand.bottom <= rect.bottom })()`), 'navigation remains fully visible while scrolling')
  await capture('interactive-globe.png')
  if (webgl) {
    const greetingState = await evaluate(`(() => { const labels = [...document.querySelectorAll('.globe-word')]; const visible = labels.filter(label => Number(label.style.opacity) > .12 && getComputedStyle(label).visibility !== 'hidden'); const boxes = visible.map(label => label.getBoundingClientRect()); return { total: labels.length, visible: visible.map(label => label.dataset.greeting), overlaps: boxes.some((a, i) => boxes.some((b, j) => j > i && a.left < b.right + 4 && a.right + 4 > b.left && a.top < b.bottom + 4 && a.bottom + 4 > b.top)) } })()`)
    console.log('Globe greeting visibility:', greetingState)
    assert(greetingState.total === 12, 'all twelve decorative greetings are present')
    assert(greetingState.visible.length >= 5 && greetingState.visible.length <= 7, 'desktop globe shows five to seven greetings')
    assert(!greetingState.overlaps, 'visible globe greetings do not overlap')
    const seen = new Set(greetingState.visible)
    for (let turn = 0; turn < 12; turn++) {
      await evaluate(`document.querySelector('.globe-controls button[aria-label="Rotate globe right"]').click()`)
      await delay(450)
      const state = await evaluate(`(() => { const labels = [...document.querySelectorAll('.globe-word')].filter(label => Number(label.style.opacity) > .12); const boxes = labels.map(label => label.getBoundingClientRect()); return { visible: labels.map(label => label.dataset.greeting), overlaps: boxes.some((a, i) => boxes.some((b, j) => j > i && a.left < b.right + 4 && a.right + 4 > b.left && a.top < b.bottom + 4 && a.bottom + 4 > b.top)) } })()`)
      state.visible.forEach(language => seen.add(language))
      assert(!state.overlaps, `globe labels remain separated after rotation ${turn + 1}`)
      if (turn === 5) await capture('interactive-globe-rotated.png')
    }
    assert(seen.size === 12, 'rotation cycles through all twelve greetings')
  }
  await evaluate(`document.querySelector('select[aria-label="Target language"]').value = 'ja'; document.querySelector('select[aria-label="Target language"]').dispatchEvent(new Event('change', {bubbles:true})); document.querySelector('.demo-action').click()`)
  assert(await evaluate(`document.querySelector('.demo-phrase.translated p')?.textContent.includes('異なる言語')`), 'simulated translation selector and action')
  await evaluate(`document.querySelector('#tab-widget').click()`)
  assert(await evaluate(`document.querySelector('#product-panel h3')?.textContent === 'Floating captions'`), 'product tabs update')
  await evaluate(`document.querySelector('.showcase-layout').scrollIntoView({behavior:'instant',block:'center'})`)
  await delay(350)
  for (const product of ['browser', 'desktop', 'widget', 'intelligence']) {
    await evaluate(`document.querySelector('#tab-${product}').click()`)
    assert(await waitFor(`document.querySelector('#tab-${product}')?.getAttribute('aria-selected') === 'true' && !!document.querySelector('.product-visual-${product}')`), `${product} tab shows its own visual`)
    await delay(120)
    await capture(`showcase-${product}-1440.png`)
  }
  await evaluate(`document.querySelector('.swap-button').click()`)
  assert(await evaluate(`document.querySelector('select[aria-label="Source language"]')?.value === 'ja' && document.querySelector('select[aria-label="Target language"]')?.value === 'en'`), 'demo swap button exchanges languages')
  await evaluate(`document.querySelector('#showcase').scrollIntoView({behavior:'instant'})`)
  await delay(650)
  await capture('interactive-showcase.png')
  const firstMetrics = await command('Performance.getMetrics')
  console.log('Browser metrics after desktop interactions:', Object.fromEntries(firstMetrics.metrics.filter(item => ['JSHeapUsedSize', 'JSHeapTotalSize', 'Nodes', 'JSEventListeners'].includes(item.name)).map(item => [item.name, item.value])))
  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await command('Page.navigate', { url: 'http://127.0.0.1:5173/?mobile-check=1' })
  assert(await waitFor(`location.search === '?mobile-check=1' && document.querySelector('h1')?.textContent.includes('Different languages.')`), 'mobile page reloads')
  await delay(400)
  assert(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), '390px layout has no horizontal overflow')
  await evaluate(`document.querySelector('.mobile-menu-button').click()`)
  assert(await evaluate(`document.querySelector('.mobile-menu-button').getAttribute('aria-expanded') === 'true'`), 'mobile menu opens')
  await evaluate(`document.querySelector('.nav-links a[href="#how-it-works"]').click()`)
  assert(await waitFor(`location.hash === '#how-it-works' && document.querySelector('.mobile-menu-button').getAttribute('aria-expanded') === 'false'`), 'mobile navigation follows section and closes menu')
  await evaluate(`window.scrollTo({top: 0, behavior: 'instant'})`)
  await delay(500)
  await capture('interactive-mobile.png')
  for (const width of [390, 768, 1280, 1440, 1920]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height: width === 1920 ? 1080 : width === 390 ? 844 : 900, deviceScaleFactor: 1, mobile: width < 768 })
    await command('Page.navigate', { url: `http://127.0.0.1:5173/?viewport=${width}` })
    assert(await waitFor(`location.search === '?viewport=${width}' && !!document.querySelector('.hero-visual')`), `${width}px page loads`)
    await delay(700)
    assert(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), `${width}px layout has no horizontal overflow`)
    const separated = await evaluate(`(() => { const text = document.querySelector('.hero-content').getBoundingClientRect(); const visual = document.querySelector('.hero-visual').getBoundingClientRect(); return innerWidth <= 900 ? text.bottom + 16 <= visual.top : text.right + 24 <= visual.left })()`)
    assert(separated, `${width}px hero columns do not overlap`)
    assert(await evaluate(`document.querySelector('.hero-lead').getBoundingClientRect().top - document.querySelector('.hero-content h1').getBoundingClientRect().bottom >= 18`), `${width}px hero heading and description have readable spacing`)
    if (webgl) assert(await evaluate(`(() => { const visual = document.querySelector('.hero-visual').getBoundingClientRect(); const canvas = document.querySelector('.hero-visual canvas')?.getBoundingClientRect(); return !!canvas && Math.abs(canvas.left - visual.left) < 2 && Math.abs(canvas.top - visual.top) < 2 && Math.abs(canvas.width - visual.width) < 2 && Math.abs(canvas.height - visual.height) < 2 && visual.top >= document.querySelector('.site-header').getBoundingClientRect().bottom - 1 })()`), `${width}px waveform canvas fills only the hero visual`)
    await capture(`hero-${width}.png`)
    if (webgl && [390, 1280, 1440, 1920].includes(width)) {
      await capture(`hero-${width}-initial.png`)
      await delay(1300); await capture(`hero-${width}-2s.png`)
      await delay(3000); await capture(`hero-${width}-5s.png`)
      await delay(5000); await capture(`hero-${width}-10s.png`)
    }
    for (const section of ['how-it-works', 'features', 'demo', 'showcase', 'final']) {
      const selector = section === 'final' ? '.final-section' : `#${section}`
      await evaluate(`document.querySelector('${selector}').scrollIntoView({behavior:'instant',block:'start'})`)
      await delay(350)
      assert(await evaluate(`(() => { const root = document.querySelector('${selector}'); const heading = root.querySelector('h2'); const bounds = heading.getBoundingClientRect(); return bounds.width > 0 && bounds.left >= -1 && bounds.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1 })()`), `${width}px ${section} heading is visible without horizontal overflow`)
      if (['how-it-works', 'demo', 'showcase'].includes(section)) assert(await evaluate(`(() => { const root = document.querySelector('${selector}'); const heading = root.querySelector('h2').getBoundingClientRect(); const description = root.querySelector('.section-heading > p:last-child, .demo-copy > p:last-child').getBoundingClientRect(); return description.top - heading.bottom >= 18 })()`), `${width}px ${section} description clears its heading`)
      if (webgl && section === 'features') assert(await evaluate(`(() => { const boxes = [...document.querySelectorAll('.globe-word')].filter(label => Number(label.style.opacity) > .12).map(label => label.getBoundingClientRect()); return !boxes.some((a, i) => boxes.some((b, j) => j > i && a.left < b.right + 4 && a.right + 4 > b.left && a.top < b.bottom + 4 && a.bottom + 4 > b.top)) })()`), `${width}px globe greetings remain collision-free`)
      await capture(`${section}-${width}.png`)
    }
    await evaluate(`window.scrollTo({top:0,behavior:'instant'})`)
    await delay(300)
    if (width <= 900) {
      await evaluate(`document.querySelector('.hero-visual').scrollIntoView({behavior:'instant',block:'center'})`)
      await delay(500)
      await capture(`hero-wave-${width}.png`)
    }
  }
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  assert(await evaluate(`matchMedia('(prefers-reduced-motion: reduce)').matches && !!document.querySelector('h1')`), 'reduced-motion preference retains page content')
  assert(await evaluate(`getComputedStyle(document.querySelector('.scroll-cue span')).animationName === 'none'`), 'reduced motion disables decorative cue animation')
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  if (webgl) {
    await evaluate(`document.querySelector('#features').scrollIntoView({behavior:'instant',block:'start'})`)
    await delay(350)
    const beforeRotation = await evaluate(`document.querySelector('.globe-word[data-greeting="hi"]')?.style.transform`)
    await evaluate(`document.querySelector('.globe-controls button[aria-label="Rotate globe right"]').click()`)
    assert(await waitFor(`document.querySelector('.globe-word[data-greeting="hi"]')?.style.transform !== ${JSON.stringify(beforeRotation)}`), 'globe rotation buttons work with reduced motion')
  }
  await evaluate(`window.scrollTo({top: 0, behavior: 'instant'})`)
  await delay(600)
  if (webgl) {
    await evaluate(`document.querySelector('#demo').scrollIntoView({behavior:'instant',block:'center'})`)
    assert(await waitFor(`document.querySelector('.scene-layer')?.dataset.renderActive === 'false'`), 'WebGL pauses when only the demo is visible')
    await evaluate(`document.querySelector('#showcase').scrollIntoView({behavior:'instant',block:'center'})`)
    assert(await waitFor(`document.querySelector('.scene-layer')?.dataset.renderActive === 'false'`), 'showcase does not inherit particle actors')
    await evaluate(`document.querySelector('.final-section').scrollIntoView({behavior:'instant',block:'center'})`)
    assert(await waitFor(`document.querySelector('.scene-layer')?.dataset.renderActive === 'false'`), 'final CTA has no WebGL actors')
    await evaluate(`window.scrollTo({top:0,behavior:'instant'})`)
    assert(await waitFor(`document.querySelector('.hero-visual')?.dataset.renderActive === 'true'`), 'hero WebGL resumes on reverse scroll')
    await capture('hero-return-1440.png')
    const lossSupported = await evaluate(`Boolean(document.querySelector('.hero-visual canvas')?.getContext('webgl2')?.getExtension('WEBGL_lose_context'))`)
    if (lossSupported) {
      await evaluate(`document.querySelector('.hero-visual canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()`)
      assert(await waitFor(`!!document.querySelector('.static-scene')`), 'lost WebGL context switches to static fallback')
    }
  }
  await command('Page.navigate', { url: 'http://127.0.0.1:5173/docs' })
  assert(await waitFor(`document.querySelector('h1')?.textContent.includes('Everything You Need to Get Started')`), 'documentation direct URL loads')
  await capture('docs-1440.png')
  await command('Page.reload')
  assert(await waitFor(`document.querySelector('h1')?.textContent.includes('Everything You Need to Get Started')`), 'documentation refresh works')
  await command('Page.navigate', { url: 'http://127.0.0.1:5173/login' })
  assert(await waitFor(`document.querySelector('h1')?.textContent.includes('Good to have you back')`), 'login direct URL loads')
  await capture('login-1440.png')
  assert(await evaluate(`!performance.getEntriesByType('resource').some(item => item.name.includes('/src/pages/immersive/') || item.name.includes('/deps/three'))`), 'login route does not load 3D modules')
  await command('Page.navigate', { url: 'http://127.0.0.1:5173/dashboard' })
  assert(await waitFor(`location.pathname === '/login' && document.querySelector('h1')?.textContent.includes('Good to have you back')`), 'signed-out dashboard redirects to login')
  authenticated = true
  await command('Page.navigate', { url: 'http://127.0.0.1:5173/dashboard' })
  assert(await waitFor(`location.pathname === '/dashboard' && !!document.querySelector('main')`), 'authenticated dashboard direct URL loads')
  assert(await evaluate(`!performance.getEntriesByType('resource').some(item => item.name.includes('/src/pages/immersive/') || item.name.includes('/deps/three'))`), 'authenticated dashboard does not load 3D modules')
  assert(errors.length === 0, `no uncaught browser exceptions (${errors.join('; ')})`)
} finally {
  socket?.close()
  child.kill()
}
