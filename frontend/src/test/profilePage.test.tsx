import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Avatar } from '../components/Avatar'
import { ProfilePictureProvider } from '../contexts/ProfilePictureContext'
import { ThemeProvider } from '../contexts/ThemeContext'
import { api } from '../lib/api'
import { ProfilePage } from '../pages/ProfilePage'

const logout = vi.fn()
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', name: 'Taylor', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: '2026-11-01T12:00:00Z' }, logout }),
}))

vi.mock('../lib/profilePicture', () => ({ squareJpeg: vi.fn(async (file: File) => { if (file.type !== 'image/png') throw new Error('This picture could not be opened.'); return 'data:image/jpeg;base64,new' }) }))

// The header uses the same Avatar, so a second one shows that both change together.
const renderPage = () => render(<ThemeProvider><MemoryRouter><ProfilePictureProvider><header data-testid="header"><Avatar className="" /></header><ProfilePage /></ProfilePictureProvider></MemoryRouter></ThemeProvider>)
const choose = (type: string) => fireEvent.change(screen.getByLabelText('Profile photo file'), { target: { files: [new File(['x'], 'photo', { type })] } })
beforeEach(() => {
  logout.mockReset()
  vi.spyOn(api, 'picture').mockResolvedValue({ image: null })
  vi.spyOn(api, 'preferences').mockResolvedValue({ source_language: 'auto', target_language: 'hi', speech_rate: 1, save_history_enabled: false })
  vi.spyOn(api, 'history').mockResolvedValue({ total: 12, limit: 3, offset: 0, items: [{ id: 'session-1', title: 'Planning', source_language: 'en', target_language: 'hi', started_at: '2026-11-01T10:00:00Z', ended_at: null }] })
  vi.spyOn(api, 'glossary').mockResolvedValue({ total: 7, limit: 1, offset: 0, items: [] })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('shows the account, real totals and recent sessions', async () => {
  renderPage()
  expect(screen.getByRole('heading', { level: 1, name: 'Taylor' })).toBeInTheDocument()
  expect(await screen.findByRole('link', { name: /12\s*Saved sessions/ })).toHaveAttribute('href', '/history')
  expect(await screen.findByRole('link', { name: /7\s*Glossary terms/ })).toHaveAttribute('href', '/glossary')
  expect(await screen.findByRole('link', { name: /Any language to Hindi/ })).toHaveAttribute('href', '/settings')
  expect(screen.getByRole('link', { name: /Planning/ })).toHaveAttribute('href', '/history/session-1')
  expect(screen.getByText('Not verified')).toBeInTheDocument()
})

it('says what could not be loaded and keeps the rest', async () => {
  vi.spyOn(api, 'preferences').mockRejectedValue(new Error('offline'))
  vi.spyOn(api, 'history').mockRejectedValue(new Error('offline'))
  renderPage()
  expect(await screen.findByText(/Preferences could not be loaded/)).toBeInTheDocument()
  expect(await screen.findByText(/Sessions could not be loaded/)).toBeInTheDocument()
  expect(await screen.findByRole('link', { name: /7\s*Glossary terms/ })).toBeInTheDocument()
})

it('explains a failed sign out', async () => {
  logout.mockRejectedValue(new Error('offline'))
  renderPage()
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(await screen.findByText('Could not sign out. Please retry.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled()
})

it('shows a new photo in the header and on the page, then removes it', async () => {
  const save = vi.spyOn(api, 'savePicture').mockResolvedValue(undefined)
  const remove = vi.spyOn(api, 'removePicture').mockResolvedValue(undefined)
  renderPage()
  expect(screen.getByTestId('header')).toHaveTextContent('TA')
  choose('image/png')
  expect(await screen.findByRole('button', { name: 'Change photo' })).toBeEnabled()
  expect(save).toHaveBeenCalledWith('data:image/jpeg;base64,new')
  expect(screen.getByTestId('header').querySelector('img')).toHaveAttribute('src', 'data:image/jpeg;base64,new')
  expect(document.querySelectorAll('img')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }))
  expect(await screen.findByRole('button', { name: 'Add photo' })).toBeEnabled()
  expect(remove).toHaveBeenCalledTimes(1)
  expect(screen.getByTestId('header')).toHaveTextContent('TA')
})

it('keeps the saved photo when a new one cannot be opened or saved', async () => {
  vi.spyOn(api, 'picture').mockResolvedValue({ image: 'data:image/jpeg;base64,saved' })
  const save = vi.spyOn(api, 'savePicture').mockRejectedValue(new Error('Cannot reach TalkBuddy.'))
  renderPage()
  await screen.findByRole('button', { name: 'Change photo' })
  choose('text/plain')
  expect(await screen.findByText('This picture could not be opened.')).toBeInTheDocument()
  expect(save).not.toHaveBeenCalled()
  choose('image/png')
  expect(await screen.findByText('Cannot reach TalkBuddy.')).toBeInTheDocument()
  expect(screen.getByTestId('header').querySelector('img')).toHaveAttribute('src', 'data:image/jpeg;base64,saved')
})
