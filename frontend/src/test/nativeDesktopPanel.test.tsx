import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { NativeDesktopPanel } from '../components/NativeDesktopPanel'
import { api } from '../lib/api'
import { launchDesktopHelper } from '../lib/desktopLaunch'

vi.mock('../lib/desktopLaunch', () => ({ launchDesktopHelper: vi.fn() }))

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('offers a real helper connection and setup guidance when no desktop is present', async () => {
  vi.spyOn(api, 'desktopStatus').mockResolvedValue({ available: false, state: 'disconnected', source: null, source_language: null, target: null, capture_active: false })
  vi.spyOn(api, 'desktopAuthorize').mockResolvedValue({ code: 'a'.repeat(43), expires_in: 60 })
  render(<NativeDesktopPanel preferences={null} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Connect Native Helper' }))
  await waitFor(() => expect(launchDesktopHelper).toHaveBeenCalledOnce())
  expect(screen.getByLabelText('One-time pairing code')).toHaveTextContent('a'.repeat(43))
  expect(screen.queryByRole('button', { name: 'Start Interpretation' })).not.toBeInTheDocument()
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
