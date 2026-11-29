import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../App'
import { api, ApiError } from '../lib/api'

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); document.querySelector('meta[name="robots"]')?.remove(); window.history.pushState({}, '', '/') })

function signedOut() { vi.spyOn(api, 'me').mockRejectedValue(new ApiError(401, 'Not authenticated')) }

it('renders the public landing page without capture or provider requests', async () => {
  signedOut()
  const health = vi.spyOn(api, 'health')
  const translate = vi.spyOn(api, 'translateText')
  window.history.pushState({}, '', '/')
  render(<App />)
  expect(await screen.findByRole('heading', { name: /Speak your language. Connect with the world./ })).toBeInTheDocument()
  expect(screen.getByLabelText('Illustrative translation demonstration')).toHaveTextContent('No audio captured')
  expect(screen.getAllByText('Text translation enabled')).toHaveLength(10)
  expect(screen.getByRole('link', { name: 'Project documentation' })).toHaveAttribute('href', 'https://github.com/vedddev/Tallkbuddy')
  expect(health).not.toHaveBeenCalled()
  expect(translate).not.toHaveBeenCalled()
  expect(document.title).toContain('Speak your language')
  fireEvent.click(screen.getByRole('button', { name: 'Theme: dark' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Light theme' }))
  expect(localStorage.getItem('talkbuddy-theme')).toBe('light')
})

it('opens mobile navigation, section anchors, and accessible FAQ answers', async () => {
  signedOut()
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
  const nav = screen.getByRole('navigation', { name: 'Mobile public navigation' })
  expect(nav).toBeInTheDocument()
  fireEvent.click(nav.querySelector('a[href="#features"]')!)
  expect(screen.queryByRole('navigation', { name: 'Mobile public navigation' })).not.toBeInTheDocument()
  const details = screen.getByText('Can I export a transcript?').closest('details')!
  fireEvent.click(details.querySelector('summary')!)
  expect(details).toHaveAttribute('open')
  fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('navigation', { name: 'Mobile public navigation' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Open menu' })).toHaveFocus()
})

it('routes public CTAs to registration and sign in', async () => {
  signedOut()
  render(<App />)
  fireEvent.click(screen.getAllByRole('link', { name: 'Get Started' })[0])
  expect(await screen.findByRole('heading', { name: 'Create your account.' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('link', { name: 'Sign in' }))
  expect(await screen.findByRole('heading', { name: 'Good to have you back.' })).toBeInTheDocument()
})

it('offers authenticated visitors a working dashboard action', async () => {
  const robots = document.createElement('meta')
  robots.setAttribute('name', 'robots')
  document.head.append(robots)
  vi.spyOn(api, 'me').mockResolvedValue({ id: 'user-1', name: 'Taylor', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: new Date().toISOString() })
  vi.spyOn(api, 'preferences').mockResolvedValue({ source_language: 'auto', target_language: 'hi', speech_rate: 1, save_history_enabled: false })
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'ok' })
  render(<App />)
  fireEvent.click((await screen.findAllByRole('link', { name: 'Open Workspace' }))[0])
  await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
  expect(await screen.findByRole('heading', { name: 'Welcome, Taylor' })).toBeInTheDocument()
  expect(document.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex,nofollow')
})

it('protects the dashboard and returns there after sign in', async () => {
  window.history.pushState({}, '', '/dashboard')
  signedOut()
  vi.spyOn(api, 'login').mockResolvedValue({ id: 'user-1', name: 'Taylor', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: new Date().toISOString() })
  vi.spyOn(api, 'preferences').mockResolvedValue({ source_language: 'auto', target_language: 'hi', speech_rate: 1, save_history_enabled: false })
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'ok' })
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Good to have you back.' })).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'taylor@example.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'some-valid-password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
  expect(await screen.findByRole('heading', { name: 'Welcome, Taylor' })).toBeInTheDocument()
})

it('keeps the legacy overview URL working', async () => {
  window.history.pushState({}, '', '/overview')
  vi.spyOn(api, 'me').mockResolvedValue({ id: 'user-1', name: 'Taylor', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: new Date().toISOString() })
  vi.spyOn(api, 'preferences').mockResolvedValue({ source_language: 'auto', target_language: 'hi', speech_rate: 1, save_history_enabled: false })
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'ok' })
  render(<App />)
  await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
  expect(await screen.findByRole('heading', { name: 'Welcome, Taylor' })).toBeInTheDocument()
})
