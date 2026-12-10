import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { NativeDesktopPanel } from '../components/NativeDesktopPanel'
import { api } from '../lib/api'
import { launchDesktopHelper } from '../lib/desktopLaunch'

vi.mock('../lib/desktopLaunch', () => ({ launchDesktopHelper: vi.fn() }))

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals() })

it('offers a real helper connection and setup guidance when no desktop is present', async () => {
  vi.spyOn(api, 'desktopStatus').mockResolvedValue({ available: false, state: 'disconnected', source: null, source_language: null, target: null, capture_active: false })
  vi.spyOn(api, 'desktopAuthorize').mockResolvedValue({ code: 'a'.repeat(43), expires_in: 60 })
  render(<NativeDesktopPanel preferences={null} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Connect Native Helper' }))
  expect(await screen.findByLabelText('One-time pairing code')).toHaveTextContent('a'.repeat(43))
  expect(launchDesktopHelper).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Open Native Helper' }))
  await waitFor(() => expect(launchDesktopHelper).toHaveBeenCalledOnce())
  expect(screen.getByText(/60 seconds left/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Start Interpretation' })).not.toBeInTheDocument()
})

it('can cancel and regenerate pairing without launching or claiming a connection', async () => {
  vi.spyOn(api, 'desktopStatus').mockResolvedValue({ available: false, state: 'disconnected', source: null, source_language: null, target: null, capture_active: false })
  const authorize = vi.spyOn(api, 'desktopAuthorize')
    .mockResolvedValueOnce({ code: 'a'.repeat(43), expires_in: 60 })
    .mockResolvedValueOnce({ code: 'b'.repeat(43), expires_in: 60 })
  render(<NativeDesktopPanel preferences={null} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Connect Native Helper' }))
  expect(await screen.findByLabelText('One-time pairing code')).toHaveTextContent('a'.repeat(43))
  fireEvent.click(screen.getByRole('button', { name: 'Generate new code' }))
  expect(await screen.findByLabelText('One-time pairing code')).toHaveTextContent('b'.repeat(43))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel pairing' }))
  expect(screen.queryByLabelText('One-time pairing code')).not.toBeInTheDocument()
  expect(launchDesktopHelper).not.toHaveBeenCalled()
  expect(authorize).toHaveBeenCalledTimes(2)
})

it('ends Connecting when an unused code expires', async () => {
  vi.spyOn(api, 'desktopStatus').mockResolvedValue({ available: false, state: 'disconnected', source: null, source_language: null, target: null, capture_active: false })
  vi.spyOn(api, 'desktopAuthorize').mockResolvedValue({ code: 'c'.repeat(43), expires_in: 1 })
  render(<NativeDesktopPanel preferences={null} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Connect Native Helper' }))
  expect(await screen.findByLabelText('One-time pairing code')).toHaveTextContent('c'.repeat(43))
  expect(await screen.findByText(/pairing code expired/i, {}, { timeout: 3000 })).toBeInTheDocument()
  expect(screen.queryByLabelText('One-time pairing code')).not.toBeInTheDocument()
  expect(screen.queryByText('Connecting', { exact: true })).not.toBeInTheDocument()
})

it('ends Connecting when code generation stalls', async () => {
  vi.spyOn(api, 'desktopStatus').mockResolvedValue({ available: false, state: 'disconnected', source: null, source_language: null, target: null, capture_active: false })
  vi.spyOn(api, 'desktopAuthorize').mockImplementation((signal) => new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
  }))
  render(<NativeDesktopPanel preferences={null} />)
  vi.useFakeTimers()
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Connect Native Helper' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(screen.getByText(/connection request timed out/i)).toBeInTheDocument()
    expect(screen.queryByText('Connecting', { exact: true })).not.toBeInTheDocument()
  } finally { vi.useRealTimers() }
})

it('requests native start without browser tab capture or automatic audio permission', async () => {
  vi.spyOn(api, 'desktopStatus').mockResolvedValue({ available: true, state: 'idle', source: 'system', source_language: 'auto', target: 'hi', capture_active: false })
  const command = vi.spyOn(api, 'desktopCommand').mockResolvedValue({ accepted: true, command_id: 'abc' })
  const getDisplayMedia = vi.fn()
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getDisplayMedia } })
  render(<NativeDesktopPanel preferences={null} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Start Interpretation' }))
  await waitFor(() => expect(command).toHaveBeenCalledWith('start', 'system', 'hi', 'auto'))
  expect(getDisplayMedia).not.toHaveBeenCalled()
  expect(await screen.findByText(/Confirm audio capture in TalkBuddy Desktop/)).toBeInTheDocument()
})

it('shows actual reported desktop state and sends pause or stop to the same session', async () => {
  vi.spyOn(api, 'desktopStatus').mockResolvedValue({ available: true, state: 'listening', source: 'microphone', source_language: 'en', target: 'mr', capture_active: true })
  const command = vi.spyOn(api, 'desktopCommand').mockResolvedValue({ accepted: true, command_id: 'abc' })
  render(<NativeDesktopPanel preferences={null} />)
  expect(await screen.findByText(/Connected · listening/)).toBeInTheDocument()
  expect(screen.getByText(/Capture active/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  await waitFor(() => expect(command).toHaveBeenCalledWith('pause', undefined, undefined, undefined))
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
  await waitFor(() => expect(command).toHaveBeenCalledWith('stop', undefined, undefined, undefined))
})
