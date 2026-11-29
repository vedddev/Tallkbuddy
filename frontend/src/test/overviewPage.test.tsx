import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { OverviewPage } from '../pages/OverviewPage'
import { AuthProvider } from '../contexts/AuthContext'
import { ThemeProvider } from '../contexts/ThemeContext'
import { api } from '../lib/api'

afterEach(() => vi.restoreAllMocks())

function renderPage() { render(<ThemeProvider><MemoryRouter><AuthProvider><OverviewPage /></AuthProvider></MemoryRouter></ThemeProvider>) }

it('shows real API reachability and an empty private history state', async () => {
  vi.spyOn(api, 'me').mockResolvedValue({ id: 'user-1', name: 'Taylor Park', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: new Date().toISOString() })
  vi.spyOn(api, 'preferences').mockResolvedValue({ source_language: 'auto', target_language: 'hi', speech_rate: 1, save_history_enabled: true })
  vi.spyOn(api, 'history').mockResolvedValue({ items: [], total: 0, offset: 0, limit: 5 })
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'ok' })
  renderPage()
  expect(await screen.findByRole('heading', { name: 'Welcome, Taylor' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Start Meeting/ })).toHaveAttribute('href', '/meeting')
  expect(screen.getByRole('link', { name: /Start Microphone/ })).toHaveAttribute('href', '/microphone')
  expect(screen.getByRole('link', { name: /Text Translator/ })).toHaveAttribute('href', '/translate')
  expect(screen.getByRole('link', { name: /Meeting Intelligence/ })).toHaveAttribute('href', '/meeting-intelligence')
  expect(screen.getByRole('link', { name: /Personal Glossary/ })).toHaveAttribute('href', '/glossary')
  expect(screen.getByRole('link', { name: /Diagnostics/ })).toHaveAttribute('href', '/diagnostics')
  expect(await screen.findByText('No saved sessions')).toBeInTheDocument()
  expect(screen.getByRole('status', { name: 'API reachable' })).toBeInTheDocument()
})

it('shows recent sessions returned by the API and reports unavailable services accurately', async () => {
  vi.spyOn(api, 'me').mockResolvedValue({ id: 'user-1', name: 'Taylor', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: new Date().toISOString() })
  vi.spyOn(api, 'preferences').mockResolvedValue({ source_language: 'en', target_language: 'hi', speech_rate: 1, save_history_enabled: true })
  vi.spyOn(api, 'history').mockResolvedValue({ items: [{ id: 'session-1', title: 'Project review', source_language: 'en', target_language: 'hi', started_at: new Date().toISOString(), ended_at: null }], total: 1, offset: 0, limit: 5 })
  vi.spyOn(api, 'health').mockRejectedValue(new Error('Offline'))
  renderPage()
  expect(await screen.findByRole('link', { name: /Project review/ })).toHaveAttribute('href', '/history/session-1')
  await waitFor(() => expect(screen.getByRole('status', { name: 'API unavailable' })).toBeInTheDocument())
  expect(screen.getByText('1', { selector: 'p' })).toBeInTheDocument()
})

it('does not fetch or show recent activity while history saving is off', async () => {
  vi.spyOn(api, 'me').mockResolvedValue({ id: 'user-1', name: 'Taylor', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: new Date().toISOString() })
  vi.spyOn(api, 'preferences').mockResolvedValue({ source_language: 'auto', target_language: 'mr', speech_rate: 1, save_history_enabled: false })
  const history = vi.spyOn(api, 'history')
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'ok' })
  renderPage()
  expect(await screen.findByText('History saving is off')).toBeInTheDocument()
  expect(screen.getByText('Marathi')).toBeInTheDocument()
  expect(history).not.toHaveBeenCalled()
})

it('shows a retry path when preferences cannot be loaded', async () => {
  vi.spyOn(api, 'me').mockResolvedValue({ id: 'user-1', name: 'Taylor', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: new Date().toISOString() })
  vi.spyOn(api, 'preferences').mockRejectedValue(new Error('Offline'))
  const history = vi.spyOn(api, 'history')
  vi.spyOn(api, 'health').mockRejectedValue(new Error('Offline'))
  renderPage()
  expect(await screen.findByRole('alert')).toHaveTextContent('Preferences are unavailable')
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  expect(history).not.toHaveBeenCalled()
})

it('shows a history error without inventing saved-session counts', async () => {
  vi.spyOn(api, 'me').mockResolvedValue({ id: 'user-1', name: 'Taylor', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: new Date().toISOString() })
  vi.spyOn(api, 'preferences').mockResolvedValue({ source_language: 'en', target_language: 'mr', speech_rate: 1, save_history_enabled: true })
  vi.spyOn(api, 'history').mockRejectedValue(new Error('Offline'))
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'ok' })
  renderPage()
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load recent sessions')
  expect(screen.getByText('Unavailable')).toBeInTheDocument()
})
