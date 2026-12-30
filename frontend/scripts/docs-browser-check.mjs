// Checks the public documentation in a real browser. Needs the dev server on port 5173.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const browser = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find(existsSync)
if (!browser) throw new Error('Chrome or Edge is not installed in a known location')
const site = 'http://127.0.0.1:5173'
const profile = join(process.cwd(), '.browser-test-profile', 'docs')
const previews = join(process.cwd(), 'previews', 'docs')
for (const directory of [profile, previews]) mkdirSync(directory, { recursive: true })
const child = spawn(browser, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-gpu', '--remote-allow-origins=*', '--remote-debugging-port=9232', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', windowsHide: true })
const pending = new Map(), errors = []
let sequence = 0, socket
try {
  let target
  for (let attempt = 0; attempt < 120 && !target; attempt++) {
    target = await fetch('http://127.0.0.1:9232/json').then(response => response.json()).then(pages => pages.find(page => page.type === 'page')).catch(() => undefined)
    if (!target) await delay(250)
  }
  if (!target) throw new Error('The browser did not start')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout: ${method}`)) }, 15000)
    pending.set(id, message => { clearTimeout(timer); message.error ? reject(new Error(message.error.message)) : resolve(message.result) })
    socket.send(JSON.stringify({ id, method, params }))
  })
  socket.onmessage = event => {
    const message = JSON.parse(event.data)
    if (message.method === 'Fetch.requestPaused') void command('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: 401, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from('{"detail":"Not authenticated"}').toString('base64') }).catch(error => errors.push(String(error)))
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text)
    if (pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id) }
  }
  const evaluate = async expression => {
    const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
    return result.result.value
  }
  const waitFor = async (expression, timeout = 15000) => {
    for (const until = Date.now() + timeout; Date.now() < until; await delay(100)) if (await evaluate(expression).catch(() => false)) return true
    return false
  }
  const assert = (condition, label) => { if (!condition) throw new Error(`FAIL ${label}`); console.log('PASS', label) }
  const capture = async (name, full = false) => {
    const height = full ? await evaluate('document.documentElement.scrollHeight') : 0
    const { data } = await command('Page.captureScreenshot', { format: 'png', ...(full && { captureBeyondViewport: true, clip: { x: 0, y: 0, width: await evaluate('innerWidth'), height, scale: 1 } }) })
    writeFileSync(join(previews, name), Buffer.from(data, 'base64'))
  }
  const resize = width => command('Emulation.setDeviceMetricsOverride', { width, height: width < 760 ? 844 : 900, deviceScaleFactor: 1, mobile: width < 760 })
  const open = async (path, heading) => {
    await command('Page.navigate', { url: site + path })
    if (!await waitFor(`location.pathname + location.hash === '${path}' && document.querySelector('.docs h1')?.textContent === '${heading}'`, 40000)) throw new Error(`FAIL ${path} did not load. ${errors.join('; ')}`)
    await evaluate('document.fonts.ready.then(() => true)')
  }
  await command('Runtime.enable')
  await command('Page.enable')
  await command('Fetch.enable', { patterns: [{ urlPattern: `${site}/api/*` }] })

  const pages = [['/docs', 'Everything you need to get started', 'home'], ['/docs/native-helper', 'Native Helper', 'guide'], ['/docs/supported-languages', 'Supported Languages', 'languages']]
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await resize(width)
    for (const [path, heading, name] of pages) {
      await open(path, heading)
      const layout = await evaluate(`({
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        clipped: [...document.querySelectorAll('.docs :is(h1, h2, h3, p, a, li, summary, button)')].filter(node => { const box = node.getBoundingClientRect(); return box.width && !node.closest('.lp-skip') && (box.left < -1 || box.right > innerWidth + 1) }).map(node => node.textContent.slice(0, 40)),
        covered: document.querySelector('h1').getBoundingClientRect().top < document.querySelector('.lp-nav').getBoundingClientRect().bottom })`)
      assert(!layout.overflow && !layout.covered && !layout.clipped.length, `${width}px ${name} fits ${layout.clipped.join('; ')}`)
      if (width === 390 || width === 1440) { await capture(`${name}-${width}.png`); await capture(`${name}-${width}-full.png`, true) }
    }
  }

  // Contrast of every visible text against its nearest solid background; gradients are checked by eye.
  await resize(1440)
  for (const [path, heading, name] of [...pages, ['/docs/troubleshooting', 'Troubleshooting', 'troubleshooting']]) {
    await open(path, heading)
    const faint = await evaluate(`(() => {
      const rgb = value => value.match(/[\\d.]+/g).map(Number)
      const light = ([r, g, b]) => { const [x, y, z] = [r, g, b].map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * x + 0.7152 * y + 0.0722 * z }
      return [...document.querySelectorAll('.docs *')].filter(node => [...node.childNodes].some(child => child.nodeType === 3 && child.data.trim())).flatMap(node => {
        let holder = node, back
        for (; holder; holder = holder.parentElement) { const style = getComputedStyle(holder); if (style.backgroundImage !== 'none') return []; back = rgb(style.backgroundColor); if (back.length === 3) break }
        const [a, b] = [light(rgb(getComputedStyle(node).color)), light(back ?? [255, 255, 255])], ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
        return ratio < 4.5 ? [node.textContent.trim().slice(0, 30) + ' ' + ratio.toFixed(2)] : [] }) })()`)
    assert(!faint.length, `${name} text contrast is at least 4.5 ${faint.join('; ')}`)
  }

  await open('/docs', 'Everything you need to get started')
  await evaluate(`dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))`)
  assert(await evaluate(`document.activeElement.type === 'search'`), 'Ctrl K focuses search')
  assert(await evaluate(`getComputedStyle(document.activeElement).outlineStyle === 'none' && getComputedStyle(document.querySelector('.docs-search-field')).outlineStyle === 'solid'`), 'search shows one focus ring')
  await command('Input.insertText', { text: 'microphone' })
  assert(await waitFor(`document.querySelectorAll('[role=option]').length > 1`), 'search lists guides')
  assert(await evaluate(`[...document.querySelectorAll('[role=option]')].slice(0, 3).every(node => { const box = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) })`), 'search results sit above the page')
  await capture('search-1440.png')
  await command('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', windowsVirtualKeyCode: 27 })
  assert(await waitFor(`!document.querySelector('[role=listbox]')`), 'Escape closes search')

  await evaluate(`document.querySelector('.docs-tasks a[href*="#connection-errors"]').click()`)
  const belowHeader = id => `(() => { const top = document.getElementById('${id}')?.getBoundingClientRect().top; return top > document.querySelector('.lp-nav').getBoundingClientRect().bottom && top < 160 })()`
  assert(await waitFor(belowHeader('connection-errors')), 'a common task opens its section below the header')
  await evaluate(`document.querySelector('.docs-pager a').scrollIntoView({ behavior: 'instant' }); document.querySelector('.docs-pager a').click()`)
  assert(await waitFor(`document.querySelector('h1').textContent === 'Keyboard Shortcuts' && scrollY === 0`), 'the next guide opens at the top')

  await open('/docs/live-meeting', 'Live Meeting')
  await evaluate(`document.querySelector('.docs-toc a[href="#meeting-apps"]').click()`)
  assert(await waitFor(belowHeader('meeting-apps')), 'contents link stops below the header')
  assert(await evaluate(`document.querySelector('.docs-sidebar').getBoundingClientRect().top >= document.querySelector('.lp-nav').getBoundingClientRect().bottom`), 'the guide list stays visible while reading')
  await delay(600)
  await capture('guide-scrolled-1440.png')
  await evaluate(`document.querySelector('.lp-wordmark').click()`)
  assert(await waitFor(`location.pathname === '/' && !!document.querySelector('.lp-hero') && scrollY < 5`), 'the wordmark opens the top of the landing page')

  await resize(390)
  await open('/docs/live-meeting', 'Live Meeting')
  await evaluate(`document.querySelector('.lp-menu-button').click()`)
  assert(await waitFor(`document.querySelector('.lp-links').offsetHeight > 100`), 'mobile menu opens')
  await capture('menu-390.png')
  await evaluate(`document.querySelector('.lp-links a[href="/docs"]').click()`)
  assert(await waitFor(`location.pathname === '/docs' && document.querySelector('.lp-links').offsetHeight === 0`), 'mobile menu navigates and closes')
  await open('/docs/no-such-guide', 'Guide not found')
  await capture('missing-390.png')
  assert(errors.length === 0, `no uncaught browser exceptions ${errors.join('; ')}`)
} finally {
  socket?.close()
  child.kill()
}
