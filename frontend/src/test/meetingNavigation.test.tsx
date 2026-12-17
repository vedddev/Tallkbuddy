import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../App'
import * as meetingAudio from '../lib/meetingAudio'
import { TranslationSocket } from '../lib/socket'

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.pushState({}, '', '/') })

function mockAuthenticatedApp() {
  const user = { id: 'test-user', name: 'Taylor', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: new Date().toISOString() }
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: URL) => ({
    ok: true, status: 200, json: async () => url.pathname === '/api/auth/me'
      ? user : { source_language: 'auto', target_language: 'hi', speech_rate: 1, save_history_enabled: false },
  })))
}

async function selectBrowserMode() {
  expect(await screen.findByRole('heading', { name: 'Native Desktop Mode' }, { timeout: 5000 })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Browser Tab Mode/ }))
  expect(await screen.findByRole('heading', { name: 'Meeting Interpreter' })).toBeInTheDocument()
}

it('opens the dedicated meeting route from the legacy hash and stops capture on navigation', async () => {
  window.history.pushState({}, '', '/workspace#meeting')
  mockAuthenticatedApp()
  const capture = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined), setOriginalMuted: vi.fn().mockResolvedValue(true), originalMuteSupported: true }
  vi.spyOn(meetingAudio, 'startMeetingCapture').mockResolvedValue(capture)
  vi.spyOn(TranslationSocket.prototype, 'connect').mockResolvedValue(undefined)
  const close = vi.spyOn(TranslationSocket.prototype, 'close').mockImplementation(() => undefined)
  render(<App />)
  await selectBrowserMode()
  expect(window.location.pathname).toBe('/meeting')
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument())
  fireEvent.click(screen.getByRole('link', { name: 'Text Translator' }))
  expect(await screen.findByRole('heading', { name: 'End interpretation and leave?' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Keep interpreting' }))
  expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument()
  expect(capture.stop).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('link', { name: 'Text Translator' }))
  expect(await screen.findByRole('heading', { name: 'End interpretation and leave?' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'End session and leave' }))
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Text Translation' })).toBeInTheDocument())
  expect(window.location.pathname).toBe('/translate')
  await waitFor(() => expect(capture.stop).toHaveBeenCalledOnce())
  expect(close).toHaveBeenCalled()
})

it('redirects the legacy translation hash to the dedicated text page', async () => {
  window.history.pushState({}, '', '/workspace#translate')
  mockAuthenticatedApp()
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Text Translation' })).toBeInTheDocument()
  expect(window.location.pathname).toBe('/translate')
  expect(screen.getByRole('link', { name: 'Text Translator' })).toHaveAttribute('aria-current', 'page')
})

it('releases microphone capture when switching to the meeting listener', async () => {
  window.history.pushState({}, '', '/microphone')
  mockAuthenticatedApp()
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { enumerateDevices: vi.fn().mockResolvedValue([]) } })
  const capture = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined), setOriginalMuted: vi.fn().mockResolvedValue(false), originalMuteSupported: false }
  vi.spyOn(meetingAudio, 'startMicrophoneCapture').mockResolvedValue(capture)
  vi.spyOn(TranslationSocket.prototype, 'connect').mockResolvedValue(undefined)
  vi.spyOn(TranslationSocket.prototype, 'close').mockImplementation(() => undefined)
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Microphone Translator' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument())
  fireEvent.click(screen.getByRole('link', { name: 'Browser Tab Audio' }))
  expect(await screen.findByRole('heading', { name: 'End interpretation and leave?' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'End session and leave' }))
  await selectBrowserMode()
  await waitFor(() => expect(capture.stop).toHaveBeenCalledOnce())
})

it('warns before leaving active interpretation for the public landing page', async () => {
  window.history.pushState({}, '', '/meeting')
  mockAuthenticatedApp()
  const capture = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined), setOriginalMuted: vi.fn().mockResolvedValue(true), originalMuteSupported: true }
  vi.spyOn(meetingAudio, 'startMeetingCapture').mockResolvedValue(capture)
  vi.spyOn(TranslationSocket.prototype, 'connect').mockResolvedValue(undefined)
  vi.spyOn(TranslationSocket.prototype, 'close').mockImplementation(() => undefined)
  render(<App />)
  await selectBrowserMode()
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: 'User profile' }))
  fireEvent.click(screen.getByRole('link', { name: 'Public site' }))
  expect(await screen.findByRole('heading', { name: 'End interpretation and leave?' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Keep interpreting' }))
  expect(capture.stop).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'User profile' }))
  fireEvent.click(screen.getByRole('link', { name: 'Public site' }))
  fireEvent.click(screen.getByRole('button', { name: 'End session and leave' }))
  expect(await screen.findByRole('heading', { name: /Different languages. One conversation./i }, { timeout: 5000 })).toBeInTheDocument()
  await waitFor(() => expect(capture.stop).toHaveBeenCalledOnce())
})

it('keeps browser capture when native mode change is cancelled and stops it when confirmed', async () => {
  window.history.pushState({}, '', '/meeting')
  mockAuthenticatedApp()
  const capture = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined), setOriginalMuted: vi.fn().mockResolvedValue(true), originalMuteSupported: true }
  vi.spyOn(meetingAudio, 'startMeetingCapture').mockResolvedValue(capture)
  vi.spyOn(TranslationSocket.prototype, 'connect').mockResolvedValue(undefined)
  vi.spyOn(TranslationSocket.prototype, 'close').mockImplementation(() => undefined)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  render(<App />)
  await selectBrowserMode()
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: /Native Desktop Mode/ }))
  expect(confirm).toHaveBeenCalledOnce()
  expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument()
  expect(capture.stop).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /Native Desktop Mode/ }))
  expect(await screen.findByRole('heading', { name: 'Native Desktop Mode' })).toBeInTheDocument()
  await waitFor(() => expect(capture.stop).toHaveBeenCalledOnce())
})

it('ends capture before opening the dashboard from an active microphone session', async () => {
  window.history.pushState({}, '', '/microphone')
  mockAuthenticatedApp()
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { enumerateDevices: vi.fn().mockResolvedValue([]) } })
  const capture = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined), setOriginalMuted: vi.fn().mockResolvedValue(false), originalMuteSupported: false }
  vi.spyOn(meetingAudio, 'startMicrophoneCapture').mockResolvedValue(capture)
  vi.spyOn(TranslationSocket.prototype, 'connect').mockResolvedValue(undefined)
  vi.spyOn(TranslationSocket.prototype, 'close').mockImplementation(() => undefined)
  render(<App />)
  await screen.findByRole('heading', { name: 'Microphone Translator' }, { timeout: 5000 })
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument())
  fireEvent.click(screen.getByRole('link', { name: 'TalkBuddy home' }))
  expect(await screen.findByRole('heading', { name: 'End interpretation and leave?' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'End session and leave' }))
  await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
  await waitFor(() => expect(capture.stop).toHaveBeenCalledOnce())
})
