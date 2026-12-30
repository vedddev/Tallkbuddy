// A small headless browser session for the page checks. Pages come from the dev server on port 5173.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

export const site = process.env.BROWSER_SITE ?? 'http://127.0.0.1:5173'

/** `respond` answers every /api/ request, so no backend or account is used. */
export async function withBrowser({ name, port, respond }, run) {
  const browser = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].find(existsSync)
  if (!browser) throw new Error('Chrome or Edge is not installed in a known location')
  const profile = join(process.cwd(), '.browser-test-profile', name)
  const previews = join(process.cwd(), 'previews', name)
  for (const directory of [profile, previews]) mkdirSync(directory, { recursive: true })
  const child = spawn(browser, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-gpu', '--remote-allow-origins=*', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', windowsHide: true })
  const pending = new Map(), errors = []
  let sequence = 0, socket
  try {
    let target
    for (let attempt = 0; attempt < 120 && !target; attempt++) {
      target = await fetch(`http://127.0.0.1:${port}/json`).then(response => response.json()).then(pages => pages.find(page => page.type === 'page')).catch(() => undefined)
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
      if (message.method === 'Fetch.requestPaused') {
        void Promise.resolve(respond(message.params.request)).then(({ status, body }) => command('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify(body)).toString('base64') })).catch(error => {
          // The page can move on while a delayed reply is waiting.
          if (!String(error).includes('Invalid InterceptionId')) errors.push(String(error))
        })
      }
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
    const capture = async (file, full = false) => {
      const clip = full && { x: 0, y: 0, width: await evaluate('innerWidth'), height: await evaluate('document.documentElement.scrollHeight'), scale: 1 }
      const { data } = await command('Page.captureScreenshot', { format: 'png', ...(clip && { captureBeyondViewport: true, clip }) })
      writeFileSync(join(previews, file), Buffer.from(data, 'base64'))
    }
    const resize = width => command('Emulation.setDeviceMetricsOverride', { width, height: width < 760 ? 844 : 900, deviceScaleFactor: 1, mobile: width < 760 })
    const open = async (path, heading) => {
      await command('Page.navigate', { url: site + path })
      if (!await waitFor(`location.pathname + location.hash === '${path}' && ${heading ? `document.querySelector('h1')?.textContent === '${heading}'` : "!!document.querySelector('h1')"}`, 40000)) throw new Error(`FAIL ${path} did not load. ${errors.join('; ')}`)
      await evaluate('document.fonts.ready.then(() => true)')
    }
    const type = text => command('Input.insertText', { text })
    const press = async (key, code) => { for (const kind of ['rawKeyDown', 'keyUp']) await command('Input.dispatchKeyEvent', { type: kind, key, windowsVirtualKeyCode: code }) }
    /** Text with less than 4.5:1 contrast on its nearest solid background. Gradients are checked by eye. */
    const faintText = root => evaluate(`(() => {
      const rgb = value => value.match(/[\\d.]+/g).map(Number)
      const light = ([r, g, b]) => { const [x, y, z] = [r, g, b].map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * x + 0.7152 * y + 0.0722 * z }
      return [...document.querySelectorAll('${root} *')].filter(node => [...node.childNodes].some(child => child.nodeType === 3 && child.data.trim())).flatMap(node => {
        let holder = node, back
        for (; holder; holder = holder.parentElement) { const style = getComputedStyle(holder); if (style.backgroundImage !== 'none') return []; back = rgb(style.backgroundColor); if (back.length === 3) break }
        const [a, b] = [light(rgb(getComputedStyle(node).color)), light(back ?? [255, 255, 255])], ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
        return ratio < 4.5 ? [node.textContent.trim().slice(0, 30) + ' ' + ratio.toFixed(2)] : [] }) })()`)
    /** Sideways overflow, clipped text, or a heading under the floating header. */
    const layoutFaults = root => evaluate(`[
      ...(document.documentElement.scrollWidth > innerWidth + 1 ? ['sideways scroll'] : []),
      ...(document.querySelector('h1').getBoundingClientRect().top < (document.querySelector('.lp-nav') ?? document.querySelector('header')).getBoundingClientRect().bottom ? ['heading covered'] : []),
      ...[...document.querySelectorAll('${root} :is(h1, h2, h3, p, a, li, summary, button, input, label)')].filter(node => { const box = node.getBoundingClientRect(); return box.width && !node.closest('.lp-skip, .overflow-x-auto') && (box.left < -1 || box.right > innerWidth + 1) }).map(node => node.textContent.slice(0, 40))]`)
    await command('Runtime.enable')
    await command('Page.enable')
    await command('Fetch.enable', { patterns: [{ urlPattern: `${site}/api/*` }] })
    await run({ evaluate, waitFor, assert, capture, resize, open, type, press, faintText, layoutFaults })
    assert(errors.length === 0, `no uncaught browser exceptions ${errors.join('; ')}`)
  } finally {
    socket?.close()
    child.kill()
  }
}
