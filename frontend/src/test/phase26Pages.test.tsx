import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { App } from '../App'
import { HelpPage } from '../pages/HelpPage'
import { HistoryPage } from '../pages/HistoryPage'
import { GlossaryPage } from '../pages/GlossaryPage'
import { api } from '../lib/api'
import type { User } from '../lib/types'

const user: User = { id: 'user-1', name: 'Taylor', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: '2026-11-01T00:00:00Z' }
const preferences = { source_language: 'auto' as const, target_language: 'hi' as const, speech_rate: 1, save_history_enabled: false }
afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.pushState({}, '', '/') })

function mockAccount() {
  vi.spyOn(api, 'me').mockResolvedValue(user)
  vi.spyOn(api, 'preferences').mockResolvedValue(preferences)
  vi.spyOn(api, 'history').mockResolvedValue({ total: 0, limit: 20, offset: 0, items: [] })
  vi.spyOn(api, 'glossary').mockResolvedValue({ total: 0, limit: 50, offset: 0, items: [] })
}

it.each([
  ['/meeting-intelligence', 'Understand the conversation'],
  ['/glossary', 'Personal Glossary'],
  ['/diagnostics', 'Session diagnostics'],
  ['/profile', 'Your profile'],
  ['/help', 'How can we help?'],
  ['/history', 'Saved sessions'],
])('opens protected feature route %s', async (route, title) => {
  mockAccount()
  window.history.pushState({}, '', route)
  render(<App />)
  expect(await screen.findByRole('heading', { name: title }, { timeout: 5000 })).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Primary navigation' }).querySelector('a[aria-current="page"]')).not.toBeNull()
})

it('returns to a protected feature deep link after sign in', async () => {
  vi.spyOn(api, 'me').mockRejectedValue(new Error('Unauthorized'))
  vi.spyOn(api, 'login').mockResolvedValue(user)
  vi.spyOn(api, 'preferences').mockResolvedValue(preferences)
  window.history.pushState({}, '', '/help')
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Good to have you back.' })).toBeInTheDocument()
  expect(window.location.pathname).toBe('/login')
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'taylor@example.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'sample-password-123' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByRole('heading', { name: 'How can we help?' })).toBeInTheDocument()
  expect(window.location.pathname).toBe('/help')
})

it('shows an honest empty Meeting Intelligence state without sending AI requests', async () => {
  mockAccount()
  const summary = vi.spyOn(api, 'summarizeMeeting')
  window.history.pushState({}, '', '/meeting-intelligence')
  render(<App />)
  expect(await screen.findByText('No finalized transcript selected')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Open Microphone' })).toHaveAttribute('href', '/microphone')
  expect(summary).not.toHaveBeenCalled()
})

it('loads only a bounded saved transcript and warns before discarding an unsaved report', async () => {
  mockAccount()
  vi.spyOn(api, 'history').mockResolvedValue({ total: 1, limit: 20, offset: 0, items: [{ id: 'session-1', title: 'Planning', source_language: 'en', target_language: 'hi', started_at: '2026-11-01T10:00:00Z', ended_at: null }] })
  const session = vi.spyOn(api, 'session').mockResolvedValue({ session: { id: 'session-1', title: 'Planning', source_language: 'en', target_language: 'hi', started_at: '2026-11-01T10:00:00Z', ended_at: null }, messages: { total: 1, limit: 50, offset: 0, items: [{ id: 'message-1', original_text: 'We decided to test the app.', translated_text: 'हमने परीक्षण का निर्णय लिया।', detected_language: 'en', created_at: '2026-11-01T10:01:00Z' }] } })
  const summarize = vi.spyOn(api, 'summarizeMeeting').mockResolvedValue({ session_id: 'session-1', summary_language: 'hi', generated_at: '2026-11-01T10:02:00Z', meeting_title: 'Planning summary', executive_summary: 'The app will be tested.', executive_summary_references: [1], key_points: [], decisions: [], action_items: [], unresolved_questions: [], recommendations: [], coverage: { total_phrases: 1, covered_phrases: 1, omitted_phrases: 0, complete: true, selection: 'original' }, ai_generated: true })
  window.history.pushState({}, '', '/meeting-intelligence')
  render(<App />)
  fireEvent.change(await screen.findByLabelText('Previously saved session'), { target: { value: 'session-1' } })
  expect(await screen.findByText('1 finalized phrases in this session')).toBeInTheDocument()
  expect(session).toHaveBeenCalledWith('session-1', 0, 100)
  expect(summarize).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Generate Summary' }))
  expect(await screen.findByText('Planning summary')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('link', { name: 'Help Center' }))
  expect(await screen.findByRole('heading', { name: 'Discard unsaved meeting report?' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Keep report' }))
  expect(window.location.pathname).toBe('/meeting-intelligence')
  fireEvent.click(screen.getByRole('link', { name: 'Help Center' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Discard report and leave' }))
  expect(await screen.findByRole('heading', { name: 'How can we help?' })).toBeInTheDocument()
})

it('filters Help Center guides locally and provides working destinations', () => {
  render(<MemoryRouter><HelpPage /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Search help'), { target: { value: 'headphones' } })
  expect(screen.getByText('Reduce audio feedback')).toBeInTheDocument()
  expect(screen.queryByText('Grant microphone permission and select a device')).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Search help'), { target: { value: 'nothing matches' } })
  expect(screen.getByText('No matching help topics')).toBeInTheDocument()
})

it('filters loaded history by date without requesting unlimited records', async () => {
  const history = vi.spyOn(api, 'history').mockResolvedValue({ total: 2, limit: 20, offset: 0, items: [
    { id: 'one', title: 'Older session', source_language: 'en', target_language: 'hi', started_at: '2026-11-01T10:00:00Z', ended_at: null },
    { id: 'two', title: 'Newer session', source_language: 'en', target_language: 'mr', started_at: '2026-11-20T10:00:00Z', ended_at: null },
  ] })
  vi.spyOn(api, 'preferences').mockResolvedValue(preferences)
  render(<MemoryRouter><HistoryPage /></MemoryRouter>)
  expect(await screen.findByText('Older session')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2026-11-10' } })
  expect(screen.queryByText('Older session')).not.toBeInTheDocument()
  expect(screen.getByText('Newer session')).toBeInTheDocument()
  expect(history).toHaveBeenCalledWith(0, 20)
})

it('opens an accessible glossary add dialog and reports duplicate API errors', async () => {
  vi.spyOn(api, 'glossary').mockResolvedValue({ total: 0, offset: 0, limit: 50, items: [] })
  vi.spyOn(api, 'addGlossary').mockRejectedValue(new Error('Glossary term already exists'))
  render(<MemoryRouter><GlossaryPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Add terminology' }))
  expect(screen.getByRole('dialog', { name: 'Add terminology' })).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Source term'), { target: { value: 'API' } })
  fireEvent.change(screen.getByLabelText('Preferred translation'), { target: { value: 'एपीआई' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add term' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('already exists'))
})

it('shows owned glossary terminology in a table with page-local filters', async () => {
  vi.spyOn(api, 'glossary').mockResolvedValue({ total: 1, offset: 0, limit: 50, items: [{ id: 'term-1', source_term: 'FastAPI', preferred_translation: 'फास्टएपीआई', source_language: 'en', target_language: 'hi', case_sensitive: true, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z' }] })
  render(<MemoryRouter><GlossaryPage /></MemoryRouter>)
  expect(await screen.findByRole('table', { name: 'Glossary terminology' })).toHaveTextContent('FastAPI')
  expect(screen.getByRole('table')).toHaveTextContent('Case-sensitive')
  fireEvent.change(screen.getByLabelText('Filter target'), { target: { value: 'mr' } })
  expect(screen.getByText('No matching terms')).toBeInTheDocument()
})
