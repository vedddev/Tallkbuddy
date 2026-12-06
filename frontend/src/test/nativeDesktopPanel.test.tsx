import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { NativeDesktopPanel } from '../components/NativeDesktopPanel'
import { api } from '../lib/api'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('shows launch guidance when no authenticated desktop is present', async () => {
  vi.spyOn(api, 'desktopStatus').mockResolvedValue({ available: false, state: 'disconnected', source: null, target: null, capture_active: false })
  render(<NativeDesktopPanel preferences={null} />)
  expect(await screen.findByText(/Launch TalkBuddy Desktop and sign in/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Start native interpretation' })).not.toBeInTheDocument()
})

it('requests native start without browser tab capture or automatic audio permission', async () => {
  vi.spyOn(api, 'desktopStatus').mockResolvedValue({ available: true, state: 'idle', source: 'system', target: 'hi', capture_active: false })
  const command = vi.spyOn(api, 'desktopCommand').mockResolvedValue({ accepted: true, command_id: 'abc' })
  const getDisplayMedia = vi.fn()
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getDisplayMedia } })
  render(<NativeDesktopPanel preferences={null} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Start native interpretation' }))
  await waitFor(() => expect(command).toHaveBeenCalledWith('start', 'system', 'hi'))
  expect(getDisplayMedia).not.toHaveBeenCalled()
  expect(await screen.findByText(/Confirm audio capture in TalkBuddy Desktop/)).toBeInTheDocument()
})

it('shows actual reported desktop state and sends pause or stop to the same session', async () => {
  vi.spyOn(api, 'desktopStatus').mockResolvedValue({ available: true, state: 'listening', source: 'microphone', target: 'mr', capture_active: true })
  const command = vi.spyOn(api, 'desktopCommand').mockResolvedValue({ accepted: true, command_id: 'abc' })
  render(<NativeDesktopPanel preferences={null} />)
  expect(await screen.findByText(/Desktop: listening/)).toBeInTheDocument()
  expect(screen.getByText(/Capture: active/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  await waitFor(() => expect(command).toHaveBeenCalledWith('pause', undefined, undefined))
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
  await waitFor(() => expect(command).toHaveBeenCalledWith('stop', undefined, undefined))
})
