import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../App'
import { api, ApiError } from '../lib/api'
import { findDocumentationTopic } from '../lib/documentation'
import { landingLanguages } from '../pages/immersive/languages'
import supportedLanguages from '../../../shared/languages.json'

const user = { id: 'user-1', name: 'Taylor', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: new Date().toISOString() }

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); window.history.pushState({}, '', '/') })

function signedOut() { vi.spyOn(api, 'me').mockRejectedValue(new ApiError(401, 'Not authenticated')) }

it('renders the public 3D landing content without capture or provider requests', async () => {
  signedOut()
  const health = vi.spyOn(api, 'health')
  const translate = vi.spyOn(api, 'translateText')
  render(<App />)
  expect(await screen.findByRole('heading', { name: /Different languages. One conversation./ })).toBeInTheDocument()
  expect(screen.getByText(/simulated; no microphone, account or AI request/i)).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Hindi' })).toBeChecked()
  expect(screen.getAllByRole('link', { name: 'Documentation' })[0]).toHaveAttribute('href', '/docs')
  expect(screen.getByRole('link', { name: /Try TalkBuddy/ })).toHaveAttribute('href', '/login')
  expect(health).not.toHaveBeenCalled()
  expect(translate).not.toHaveBeenCalled()
  expect(document.title).toContain('Different languages')
})

it('shows the example sentence in the chosen language, in either direction', async () => {
  signedOut()
  render(<App />)
  expect(await screen.findByText('क्या हम मीटिंग गुरुवार को रख सकते हैं?')).toHaveAttribute('lang', 'hi')
  fireEvent.click(screen.getByRole('radio', { name: 'French' }))
  expect(screen.queryByText('क्या हम मीटिंग गुरुवार को रख सकते हैं?')).not.toBeInTheDocument()
  expect(screen.getByText(/On peut déplacer/)).toHaveAttribute('lang', 'fr')
  fireEvent.click(screen.getByRole('button', { name: 'Swap languages' }))
  expect(screen.getByLabelText('Source language')).toHaveValue('fr')
  expect(screen.getByRole('radio', { name: 'English' })).toBeChecked()
})

it('offers exactly the languages the product supports', async () => {
  expect(landingLanguages.map((language) => language.code).sort()).toEqual(supportedLanguages.filter((language) => language.api_enabled).map((language) => language.code).sort())
})

it('links only to documentation pages that exist', async () => {
  signedOut()
  render(<App />)
  await screen.findByRole('heading', { name: /Different languages. One conversation./ })
  const guides = screen.getAllByRole('link').map((link) => link.getAttribute('href') ?? '').filter((href) => href.startsWith('/docs/'))
  expect(guides.length).toBeGreaterThan(8)
  guides.forEach((href) => expect(findDocumentationTopic(href.slice('/docs/'.length)), href).toBeDefined())
})

it('keeps section navigation and the mobile menu usable', async () => {
  signedOut()
  render(<App />)
  const menu = await screen.findByRole('button', { name: 'Toggle menu' })
  fireEvent.click(menu)
  expect(menu).toHaveAttribute('aria-expanded', 'true')
  fireEvent.click(screen.getByRole('link', { name: 'Features' }))
  expect(menu).toHaveAttribute('aria-expanded', 'false')
  expect(document.getElementById('features')).toBeInTheDocument()
  expect(document.getElementById('how-it-works')).toBeInTheDocument()
})

it('routes signed-out CTAs through login while preserving invitation registration', async () => {
  signedOut()
  render(<App />)
  fireEvent.click(await screen.findByRole('link', { name: /Try TalkBuddy/ }))
  expect(await screen.findByRole('heading', { name: 'Good to have you back.' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('link', { name: 'Create an account' }))
  expect(await screen.findByRole('heading', { name: 'Create your account.' })).toBeInTheDocument()
  expect(screen.getByLabelText(/Private beta invitation code/)).toBeInTheDocument()
})

it('offers authenticated visitors a working workspace action', async () => {
  vi.spyOn(api, 'me').mockResolvedValue(user)
  vi.spyOn(api, 'preferences').mockResolvedValue({ source_language: 'auto', target_language: 'hi', speech_rate: 1, save_history_enabled: false })
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'ok' })
  render(<App />)
  fireEvent.click((await screen.findAllByRole('link', { name: /Open Workspace/ }))[0])
  await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
  expect(await screen.findByRole('heading', { name: 'Welcome, Taylor' })).toBeInTheDocument()
})

it('protects the dashboard and returns there after sign in', async () => {
  window.history.pushState({}, '', '/dashboard')
  signedOut()
  vi.spyOn(api, 'login').mockResolvedValue(user)
  vi.spyOn(api, 'preferences').mockResolvedValue({ source_language: 'auto', target_language: 'hi', speech_rate: 1, save_history_enabled: false })
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'ok' })
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Good to have you back.' })).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: user.email } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'some-valid-password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
  expect(await screen.findByRole('heading', { name: 'Welcome, Taylor' })).toBeInTheDocument()
})

it('keeps the legacy overview URL working', async () => {
  window.history.pushState({}, '', '/overview')
  vi.spyOn(api, 'me').mockResolvedValue(user)
  vi.spyOn(api, 'preferences').mockResolvedValue({ source_language: 'auto', target_language: 'hi', speech_rate: 1, save_history_enabled: false })
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'ok' })
  render(<App />)
  await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
  expect(await screen.findByRole('heading', { name: 'Welcome, Taylor' })).toBeInTheDocument()
})
