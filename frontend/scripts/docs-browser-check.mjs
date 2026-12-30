// Checks the public documentation in a real browser. Needs the dev server on port 5173.
import { setTimeout as delay } from 'node:timers/promises'
import { withBrowser } from './browser.mjs'

const respond = () => ({ status: 401, body: { detail: 'Not authenticated' } })
await withBrowser({ name: 'docs', port: 9232, respond }, async ({ evaluate, waitFor, assert, capture, resize, open, type, press, faintText, layoutFaults }) => {
  const pages = [['/docs', 'Everything you need to get started', 'home'], ['/docs/native-helper', 'Native Helper', 'guide'], ['/docs/supported-languages', 'Supported Languages', 'languages']]
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await resize(width)
    for (const [path, heading, name] of pages) {
      await open(path, heading)
      const faults = await layoutFaults('.docs')
      assert(!faults.length, `${width}px ${name} fits ${faults.join('; ')}`)
      if (width === 390 || width === 1440) { await capture(`${name}-${width}.png`); await capture(`${name}-${width}-full.png`, true) }
    }
  }

  await resize(1440)
  for (const [path, heading, name] of [...pages, ['/docs/troubleshooting', 'Troubleshooting', 'troubleshooting']]) {
    await open(path, heading)
    const faint = await faintText('.docs')
    assert(!faint.length, `${name} text contrast is at least 4.5 ${faint.join('; ')}`)
  }

  await open('/docs', 'Everything you need to get started')
  await evaluate(`dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))`)
  assert(await evaluate(`document.activeElement.type === 'search'`), 'Ctrl K focuses search')
  assert(await evaluate(`getComputedStyle(document.activeElement).outlineStyle === 'none' && getComputedStyle(document.querySelector('.docs-search-field')).outlineStyle === 'solid'`), 'search shows one focus ring')
  await type('microphone')
  assert(await waitFor(`document.querySelectorAll('[role=option]').length > 1`), 'search lists guides')
  assert(await evaluate(`[...document.querySelectorAll('[role=option]')].slice(0, 3).every(node => { const box = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) })`), 'search results sit above the page')
  await capture('search-1440.png')
  await press('Escape', 27)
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
})
