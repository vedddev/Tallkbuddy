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
const profile = join(process.cwd(), '.browser-test-profile', webgl ? 'webgl' : 'fallback')
mkdirSync(profile, { recursive: true })
const port = webgl ? 9230 : 9231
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
    const directory = join(process.cwd(), 'previews', 'landing', webgl ? 'webgl' : 'fallback')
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
  const onScreen = selector => evaluate(`document.querySelector('${selector}').scrollIntoView({ behavior: 'instant', block: 'center' })`)
  const step = (index, block = 'center') => evaluate(`document.querySelectorAll('.lp-step')[${index}].scrollIntoView({ behavior: 'instant', block: '${block}' })`)
  const heroReady = await waitFor(`document.querySelector('h1')?.textContent.includes('Different languages.')`, 60000)
  if (!heroReady) console.log('Hero diagnostics:', await evaluate(`({url:location.href,ready:document.readyState,text:document.body?.innerText?.slice(0,400)})`), errors, browserErrors)
  assert(heroReady, 'hero renders')
  assert(await waitFor(webgl ? `document.querySelector('.lp-stage').dataset.ready === 'true' && !!document.querySelector('.lp-stage canvas.lp-canvas, .lp-canvas canvas')` : `!!document.querySelector('.lp-flat-screen')`), webgl ? 'laptop renders in WebGL' : 'flat screen replaces WebGL')
  if (webgl) {
    const renderer = await evaluate(`(() => { const gl = document.querySelector('.lp-canvas canvas').getContext('webgl2'); if (!gl || gl.isContextLost()) return null; const info = gl.getExtension('WEBGL_debug_renderer_info'); return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) })()`)
    assert(Boolean(renderer), 'WebGL context remains active')
    console.log('WebGL renderer:', renderer)
  } else assert(await waitFor(`(() => { const pixel = document.querySelector('.lp-flat-screen').getContext('2d').getImageData(700, 700, 1, 1).data; return pixel[3] === 255 })()`), 'flat screen shows the call')
  assert(await evaluate(`document.querySelector('.lp-header .lp-button').getAttribute('href') === '/login'`), 'signed-out header link opens local login')
  assert(await evaluate(`[...document.querySelectorAll('a[href^="#"]')].every(link => document.querySelector(link.getAttribute('href')))`), 'all in-page navigation targets exist')

  for (const name of ['listening', 'working', 'translated']) assert(await waitFor(`document.querySelector('.lp-stage').dataset.step === '${name}'`, 9000), `hero call reaches ${name}`)
  await delay(500)
  await capture('hero.png')
  for (const [index, name] of ['listening', 'working', 'translated'].entries()) {
    await step(index)
    assert(await waitFor(`document.querySelector('.lp-stage').dataset.active === '${index + 1}' && document.querySelector('.lp-stage').dataset.step === '${name}'`), `step ${index + 1} shows ${name} captions`)
    await delay(900)
    await capture(`step-${index + 1}.png`)
  }
  if (webgl) {
    // Count draws: motion while scrolling, none at rest.
    await evaluate(`(() => { const gl = document.querySelector('.lp-canvas canvas').getContext('webgl2'); window.draws = 0; const draw = gl.drawElements.bind(gl); gl.drawElements = (...values) => { window.draws++; draw(...values) } })()`)
    await step(0)
    assert(await waitFor(`window.draws > 0`, 3000), 'scrolling moves the laptop')
    await delay(2500)
    const resting = await evaluate('window.draws')
    await delay(1000)
    assert(await evaluate('window.draws') === resting, 'a resting scene draws nothing')
  }

  await evaluate(`document.querySelector('a[href="#features"]').click()`)
  assert(await waitFor(`location.hash === '#features' && Math.abs(document.querySelector('#features').getBoundingClientRect().top) < 3 && document.querySelector('#lp-features').getBoundingClientRect().top > document.querySelector('.lp-header').offsetHeight`), 'anchor navigation shows the section heading below the header')
  assert(await waitFor(`document.querySelector('.lp-stage').dataset.renderActive === 'false'`), '3D rendering stops off screen')

  await capture('features.png')
  for (const [selector, name] of [['.lp-tile-terms', 'tiles'], ['.lp-companion', 'companion'], ['.lp-privacy', 'privacy'], ['.lp-footer', 'footer']]) { await onScreen(selector); await delay(200); await capture(`${name}.png`) }

  await onScreen('.lp-choices')
  await evaluate(`document.querySelector('input[aria-label="Japanese"]').click()`)
  assert(await waitFor(`document.querySelector('.lp-translation').textContent.includes('会議を木曜日')`), 'choosing a language shows its sentence')
  await capture('languages.png')
  await evaluate(`document.querySelector('button[aria-label="Swap languages"]').click()`)
  assert(await waitFor(`document.querySelector('select[aria-label="Source language"]').value === 'ja' && document.querySelector('input[aria-label="English"]').checked`), 'swap exchanges languages')

  for (const width of [360, 390, 768, 1024, 1280, 1440, 1920]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height: width < 760 ? 844 : 900, deviceScaleFactor: 1, mobile: width < 760 })
    await command('Page.navigate', { url: `http://127.0.0.1:5173/?viewport=${width}` })
    assert(await waitFor(`location.search === '?viewport=${width}' && !!document.querySelector('.lp-hero-copy')`), `${width}px page loads`)
    await evaluate('document.fonts.ready.then(() => true)')
    const layout = await evaluate(`(() => { const box = selector => document.querySelector(selector).getBoundingClientRect(); const copy = box('.lp-hero-copy'), title = [...document.querySelectorAll('h1 span')]; return {
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      separated: copy.bottom <= innerHeight && title.every(line => line.getClientRects().length === 1 && (innerWidth < 760 || line.offsetHeight < parseFloat(getComputedStyle(line).fontSize) * 1.5)),
      clipped: [...document.querySelectorAll('.landing :is(h1, h2, h3, p, td, th, dt, dd, a, select)')].filter(node => { const rect = node.getBoundingClientRect(); return rect.width && !node.closest('.lp-hidden, .lp-skip') && (rect.left < -1 || rect.right > innerWidth + 1) }).map(node => node.textContent.slice(0, 40)) } })()`)
    assert(!layout.overflow && layout.separated && !layout.clipped.length, `${width}px layout fits (${layout.clipped.join('; ') || 'nothing clipped'})`)
    if (webgl) assert(await waitFor(`(() => { const canvas = document.querySelector('.lp-canvas canvas')?.getBoundingClientRect(), stage = document.querySelector('.lp-stage'); return stage.dataset.ready === 'true' && !!canvas && Math.abs(canvas.width - stage.clientWidth) < 2 && Math.abs(canvas.height - stage.clientHeight) < 2 })()`), `${width}px scene fills its space`)
    if (width === 390) {
      await evaluate(`document.querySelector('.lp-menu-button').click()`)
      assert(await waitFor(`document.querySelector('.lp-menu-button').getAttribute('aria-expanded') === 'true' && document.querySelector('.lp-links').offsetHeight > 100`), 'mobile menu opens')
      await evaluate(`document.querySelector('.lp-links a[href="#how-it-works"]').click()`)
      assert(await waitFor(`location.hash === '#how-it-works' && document.querySelector('.lp-links').offsetHeight === 0`), 'mobile navigation follows section and closes menu')
      await delay(1200) // Let the smooth scroll finish before returning to the hero.
      await evaluate(`scrollTo({ top: 0, behavior: 'instant' })`)
    }
    await delay(1600)
    await capture(`hero-${width}.png`)
    if (width === 390) for (const selector of ['.lp-step', '.lp-choices', '.lp-tile-meeting', '.lp-tile-terms', '.lp-privacy', '.lp-footer']) { await onScreen(selector); await delay(700); await capture(`mobile${selector.replace('.lp', '')}.png`) }
  }

  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await command('Page.navigate', { url: 'http://127.0.0.1:5173/?reduced=1' })
  assert(await waitFor(`location.search === '?reduced=1' && document.querySelector('.lp-stage')?.dataset.step === 'translated'`), 'reduced motion shows one finished example')
  await delay(3000)
  assert(await evaluate(`document.querySelector('.lp-stage').dataset.step === 'translated'`), 'reduced motion does not play the call')
  if (webgl) {
    await evaluate(`document.querySelector('.lp-canvas canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()`)
    assert(await waitFor(`!!document.querySelector('.lp-flat-screen')`), 'a lost WebGL context switches to the flat screen')
  }
  await command('Page.navigate', { url: 'http://127.0.0.1:5173/docs' })
  assert(await waitFor(`document.querySelector('h1')?.textContent.includes('Everything you need to get started')`), 'documentation direct URL loads')
  await capture('docs-1440.png')
  await command('Page.reload')
  assert(await waitFor(`document.querySelector('h1')?.textContent.includes('Everything you need to get started')`), 'documentation refresh works')
  await command('Page.navigate', { url: 'http://127.0.0.1:5173/login' })
  assert(await waitFor(`document.querySelector('h1')?.textContent.includes('Good to have you back')`), 'login direct URL loads')
  await capture('login-1440.png')
  assert(await evaluate(`!performance.getEntriesByType('resource').some(item => item.name.includes('/src/pages/immersive/Scene') || item.name.includes('/deps/three'))`), 'login route does not load 3D modules')
  await command('Page.navigate', { url: 'http://127.0.0.1:5173/dashboard' })
  assert(await waitFor(`location.pathname === '/login' && document.querySelector('h1')?.textContent.includes('Good to have you back')`), 'signed-out dashboard redirects to login')
  authenticated = true
  await command('Page.navigate', { url: 'http://127.0.0.1:5173/dashboard' })
  assert(await waitFor(`location.pathname === '/dashboard' && !!document.querySelector('main')`), 'authenticated dashboard direct URL loads')
  assert(await evaluate(`!performance.getEntriesByType('resource').some(item => item.name.includes('/src/pages/immersive/Scene') || item.name.includes('/deps/three'))`), 'authenticated dashboard does not load 3D modules')
  assert(errors.length === 0, `no uncaught browser exceptions (${errors.join('; ')})`)
} finally {
  socket?.close()
  child.kill()
}
