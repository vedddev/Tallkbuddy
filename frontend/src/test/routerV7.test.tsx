import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../App'
import { api, ApiError } from '../lib/api'

const user = {
  id: 'router-test-user', name: 'Taylor', email: 'taylor@example.com',
  is_active: true, email_verified: false, created_at: '2026-11-01T00:00:00Z',
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.history.replaceState({}, '', '/')
})

function signedIn() {
  vi.spyOn(api, 'me').mockResolvedValue(user)
  vi.spyOn(api, 'preferences').mockResolvedValue({
    source_language: 'auto', target_language: 'hi', speech_rate: 1, save_history_enabled: false,
  })
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'ok' })
}

it('keeps protected browser Back and Forward navigation working', async () => {
  signedIn()
  window.history.replaceState({}, '', '/dashboard')
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Welcome, Taylor' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('link', { name: 'Help Center' }))
  expect(await screen.findByRole('heading', { name: 'How can we help?' })).toBeInTheDocument()
  act(() => window.history.back())
  await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
  expect(await screen.findByRole('heading', { name: 'Welcome, Taylor' })).toBeInTheDocument()
  act(() => window.history.forward())
  await waitFor(() => expect(window.location.pathname).toBe('/help'))
  expect(await screen.findByRole('heading', { name: 'How can we help?' })).toBeInTheDocument()
})

it('loads a protected deep link again after an application refresh', async () => {
  signedIn()
  window.history.replaceState({}, '', '/help')
  const first = render(<App />)
  expect(await screen.findByRole('heading', { name: 'How can we help?' })).toBeInTheDocument()
  first.unmount()
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'How can we help?' })).toBeInTheDocument()
  expect(window.location.pathname).toBe('/help')
})

it('routes an unknown URL to the public landing page', async () => {
  vi.spyOn(api, 'me').mockRejectedValue(new ApiError(401, 'Not authenticated'))
  window.history.replaceState({}, '', '/not-a-route')
  render(<App />)
  expect(await screen.findByRole('heading', { name: /Speak your language. Connect with the world./ })).toBeInTheDocument()
  expect(window.location.pathname).toBe('/')
})
