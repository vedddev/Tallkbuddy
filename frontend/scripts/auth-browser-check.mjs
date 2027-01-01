// Checks sign in, register and password reset in both themes. All API answers are made up here; no real account is used.
import { withBrowser } from './browser.mjs'
import { mockApi } from './workspace-mock.mjs'

const user = { id: 'browser-check-user', name: 'Browser Check', email: 'browser-check@example.invalid', is_active: true, email_verified: false, created_at: '2026-01-01T00:00:00Z' }
const sent = []
let signedIn = false
function respond(request) {
  const { url, method, postData } = request, { pathname } = new URL(url)
  if (method === 'POST') sent.push({ pathname, ...JSON.parse(postData) })
  if (pathname === '/api/auth/register') return { status: 201, body: user }
  if (pathname === '/api/auth/login') {
    signedIn = sent.at(-1).password === 'the-right-password'
    return signedIn ? { status: 200, body: user } : { status: 401, body: { detail: 'Incorrect email or password.' } }
  }
  if (pathname === '/api/auth/forgot-password') return { status: 200, body: { message: 'ok' } }
  if (pathname === '/api/auth/reset-password') return sent.at(-1).token === 'good-code' ? { status: 200, body: { message: 'ok' } } : { status: 400, body: { detail: 'This link has expired or was already used. Ask for a new one.' } }
  return signedIn ? mockApi(request) : { status: 401, body: { detail: 'Not authenticated' } }
}

await withBrowser({ name: 'auth', port: 9233, respond }, async ({ evaluate, waitFor, assert, capture, resize, open, type, press, faintText, layoutFaults }) => {
  const pages = [['/login', 'Good to have you back.', 'login'], ['/register', 'Create your account.', 'register'], ['/forgot-password', 'Reset your password.', 'forgot'], ['/reset-password#old-code', 'Choose a new password.', 'reset']]
  await resize(1440)
  await open(...pages[0])
  for (const theme of ['light', 'dark']) {
    await evaluate(`document.querySelector('[aria-label="Use ${theme} theme"]').click()`)
    assert(await waitFor(`document.documentElement.dataset.theme === '${theme}' && localStorage.getItem('talkbuddy-theme') === '${theme}'`), `the switch chooses ${theme}`)
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
      await resize(width)
      for (const [path, heading, name] of pages) {
        await open(path, heading)
        const faults = await layoutFaults('.auth')
        assert(!faults.length, `${theme} ${width}px ${name} fits ${faults.join('; ')}`)
        if (width === 1440) {
          const faint = await faintText('.auth')
          assert(!faint.length, `${theme} ${name} text contrast is at least 4.5 ${faint.join('; ')}`)
          assert(await evaluate(`document.querySelector('.auth-card').getBoundingClientRect().bottom <= innerHeight`), `${theme} ${name} form fits without scrolling`)
        }
        if (width === 390 || width === 1440) await capture(`${name}-${theme}-${width}.png`, width === 390)
      }
    }
  }

  await resize(1440)
  const focus = id => evaluate(`document.getElementById('${id}').focus()`)
  await open(...pages[0])
  assert(await evaluate(`document.documentElement.dataset.theme === 'dark'`), 'the chosen theme survives a reload')
  await focus('auth-email'); await type('taylor@example.invalid')
  await press('Tab', 9); await type('a-wrong-password')
  await evaluate(`document.querySelector('.auth-card form').requestSubmit()`)
  assert(await waitFor(`document.querySelector('[role=alert]')?.textContent === 'Incorrect email or password.'`), 'a failed sign-in explains itself')
  const faint = await faintText('.auth-card')
  assert(!faint.length, `error text is readable ${faint.join('; ')}`)
  await capture('login-error-dark.png')
  await evaluate(`document.querySelector('.auth-other a').click()`)
  assert(await waitFor(`location.pathname === '/register' && !document.querySelector('[role=alert]')`), 'register opens without the old error')

  await open(...pages[1])
  for (const [id, text] of [['auth-name', 'Taylor'], ['auth-email', 'taylor@example.invalid'], ['auth-invitation', 'sample-invitation-code-for-check'], ['auth-password', 'too-short']]) { await focus(id); await type(text) }
  assert(await evaluate(`!document.querySelector('.auth-card form').checkValidity()`), 'a short password is refused')
  await type('-the-right-password')
  await evaluate(`document.querySelector('.auth-card form').requestSubmit()`)
  assert(await waitFor(`location.pathname === '/login' && document.querySelector('[role=status]')?.textContent.startsWith('Account created')`), 'registering leads to sign in')
  const registration = sent.find(({ pathname }) => pathname === '/api/auth/register')
  assert(registration.name === 'Taylor' && registration.invitation_code === 'sample-invitation-code-for-check', 'registration sends the name and invitation code')
  await capture('login-created-dark.png')

  await open(...pages[0])
  await focus('auth-email'); await type('taylor@example.invalid')
  await evaluate(`document.querySelector('.auth-forgot').click()`)
  assert(await waitFor(`document.querySelector('h1')?.textContent === 'Reset your password.' && document.getElementById('auth-email')?.value === 'taylor@example.invalid'`), 'forgot password keeps the typed email')
  await evaluate(`document.querySelector('.auth-card form').requestSubmit()`)
  assert(await waitFor(`document.querySelector('h1')?.textContent === 'Check your email.'`), 'asking for a link confirms it')
  const sentFaint = await faintText('.auth-card')
  assert(!sentFaint.length, `the confirmation is readable ${sentFaint.join('; ')}`)
  await capture('forgot-sent-dark.png')
  const change = async code => {
    await evaluate(`location.href = 'about:blank'`)
    await open('/reset-password#' + code, 'Choose a new password.')
    await focus('auth-password'); await type('a-completely-new-password')
    await evaluate(`document.querySelector('.auth-card form').requestSubmit()`)
  }
  await change('old-code')
  assert(await waitFor(`document.querySelector('[role=alert]')?.textContent.includes('already used')`), 'a used link explains itself')
  await capture('reset-error-dark.png')
  await change('good-code')
  assert(await waitFor(`location.pathname === '/login' && document.querySelector('.auth-success')?.textContent.startsWith('Password changed')`), 'a new password leads to sign in')

  await open(...pages[0])
  await focus('auth-email'); await type('taylor@example.invalid')
  await focus('auth-password'); await type('the-right-password')
  await press('Enter', 13)
  await evaluate(`document.querySelector('.auth-card form')?.requestSubmit()`)
  assert(await waitFor(`location.pathname === '/dashboard'`), 'signing in opens the dashboard')
})
