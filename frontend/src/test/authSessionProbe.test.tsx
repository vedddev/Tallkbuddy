import { StrictMode } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from '../contexts/AuthContext'
import { api, ApiError } from '../lib/api'
import type { User } from '../lib/types'

const user: User = {
  id: 'local-test-user', name: 'Taylor', email: 'taylor@example.com',
  is_active: true, email_verified: false, created_at: '2026-01-01T00:00:00Z',
}

function SessionLabel() {
  const { user: current, loading } = useAuth()
  return <span>{loading ? 'Checking' : current?.name ?? 'Signed out'}</span>
}

afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('shares one pending session probe across StrictMode effect remounts', async () => {
  let finish!: (value: User) => void
  const pending = new Promise<User>((resolve) => { finish = resolve })
  const me = vi.spyOn(api, 'me').mockReturnValueOnce(pending).mockResolvedValue(user)
  const view = render(<StrictMode><AuthProvider><SessionLabel /></AuthProvider></StrictMode>)
  expect(me).toHaveBeenCalledTimes(1)
  finish(user)
  expect(await screen.findByText('Taylor')).toBeInTheDocument()
  view.unmount()
  render(<AuthProvider><SessionLabel /></AuthProvider>)
  expect(await screen.findByText('Taylor')).toBeInTheDocument()
  expect(me).toHaveBeenCalledTimes(2) // A later mount revalidates; nothing is cached.
})

it('treats an expected signed-out probe as ordinary state without a warning', async () => {
  vi.spyOn(api, 'me').mockRejectedValueOnce(new ApiError(401, 'Not authenticated'))
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  render(<StrictMode><AuthProvider><SessionLabel /></AuthProvider></StrictMode>)
  expect(await screen.findByText('Signed out')).toBeInTheDocument()
  expect(warning).not.toHaveBeenCalled()
})
