// Checks the signed-in pages with made-up data. Pass "light" or "dark"; the two can run side by side.
import { withBrowser } from './browser.mjs'
import { mockApi } from './workspace-mock.mjs'

const theme = process.argv[2] === 'light' ? 'light' : 'dark'
const pages = [
  ['/dashboard'], ['/translate', 'Text Translation'], ['/microphone', 'Microphone Translator'], ['/meeting', 'Native Desktop Mode'],
  ['/meeting-intelligence', 'Meeting Intelligence'], ['/history', 'Saved sessions'], ['/history/session-0', 'Supplier call'],
  ['/glossary', 'Personal Glossary'], ['/diagnostics', 'Session diagnostics'], ['/settings', 'Your preferences'],
  ['/help', 'How can we help?'], ['/profile', 'Your profile'], ['/workspace', 'Let’s get talking.'],
]

await withBrowser({ name: `workspace-${theme}`, port: theme === 'light' ? 9234 : 9235, respond: mockApi }, async ({ evaluate, waitFor, assert, capture, resize, open, type, press, faintText, layoutFaults }) => {
  await resize(1440)
  await open('/help', 'How can we help?')
  await evaluate(`localStorage.setItem('talkbuddy-onboarding-complete', 'true'); localStorage.setItem('talkbuddy-theme', '${theme}'); document.cookie = 'talkbuddy_csrf=check; path=/'`)
  for (const [path, heading] of pages) {
    const name = path.slice(1).replace('/', '-')
    await resize(1440)
    await open(path, heading)
    assert(await waitFor(`document.documentElement.dataset.theme === '${theme}' && !document.querySelector('main .animate-pulse, main .tb-loader')`), `${name} loads in ${theme}`)
    const faint = await faintText('.workspace')
    assert(!faint.length, `${name} text contrast is at least 4.5 ${faint.join('; ')}`)
    assert(await evaluate(`!document.querySelector('main [role=alert]')`), `${name} shows no error`)
    await capture(`${name}-1440.png`)
    for (const width of [360, 768, 1024, 1920]) {
      await resize(width)
      await waitFor(`innerWidth === ${width}`)
      const faults = await layoutFaults('main')
      assert(!faults.length, `${name} fits ${width}px ${faults.join('; ')}`)
      if (width === 360 && ['dashboard', 'microphone'].includes(name)) await capture(`${name}-360.png`)
    }
  }

  await resize(1440)
  await open('/translate', 'Text Translation')
  await evaluate(`document.querySelector('main textarea').focus()`)
  await type('Can we move the meeting to Thursday?')
  await evaluate(`[...document.querySelectorAll('main button')].find(node => /^Translate/.test(node.textContent.trim())).click()`)
  assert(await waitFor(`document.querySelector('main').textContent.includes('गुरुवार')`), 'translating shows the answer')
  await capture('translate-answer.png')
  await evaluate(`document.querySelector('[id=translate-target] + button').click()`)
  assert(await waitFor(`!!document.querySelector('[role=listbox]')`), 'the language list opens')
  await capture('language-list.png')
  await press('Escape', 27)
  await evaluate(`document.querySelector('header .liquid-search').click()`)
  assert(await waitFor(`!!document.querySelector('dialog[open]')`), 'search opens')
  const faint = await faintText('dialog[open]')
  assert(!faint.length, `search text is readable ${faint.join('; ')}`)
  await capture('search.png')
})
