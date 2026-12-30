import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// Each test gets fresh modules, as after a page load.
async function load() {
  vi.resetModules()
  const { WakingNotice } = await import('../components/WakingNotice')
  const { apiRequest } = await import('../lib/api')
  const { AuthProvider, useAuth } = await import('../contexts/AuthContext')
  return { WakingNotice, apiRequest, AuthProvider, useAuth }
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('explains a long first wait and disappears when the server answers', async () => {
  let answer = (_response: Response) => {}
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { answer = resolve })))
  const { WakingNotice, apiRequest } = await load()
  render(<WakingNotice />)
  const request = apiRequest('/api/health')
  await wait(3_900)
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
  await wait(200)
  expect(screen.getByRole('status')).toHaveTextContent('Waking up TalkBuddy')
  await wait(75_000)
  expect(screen.getByRole('status')).toHaveTextContent('Still waking up')
  await act(async () => { answer(json(200, {})); await request })
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
})

it('stays quiet for slow requests while the server is known to be awake', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(json(200, {})).mockReturnValue(new Promise(() => {}))
  vi.stubGlobal('fetch', fetchMock)
  const { WakingNotice, apiRequest } = await load()
  render(<WakingNotice />)
  await act(async () => { await apiRequest('/api/health') })
  void apiRequest('/api/history')
  await wait(30_000)
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
})

it('shows again after the server has had time to fall asleep', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(json(200, {})).mockReturnValue(new Promise(() => {}))
  vi.stubGlobal('fetch', fetchMock)
  const { WakingNotice, apiRequest } = await load()
  render(<WakingNotice />)
  await act(async () => { await apiRequest('/api/health') })
  await wait(16 * 60_000)
  void apiRequest('/api/history')
  await wait(4_100)
  expect(screen.getByRole('status')).toHaveTextContent('Waking up TalkBuddy')
})

it('counts live messages as the server being awake', async () => {
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
  const { WakingNotice, apiRequest } = await load()
  const { serverAnswered } = await import('../lib/serverWake')
  render(<WakingNotice />)
  await wait(30 * 60_000)
  serverAnswered()
  void apiRequest('/api/meeting-intelligence')
  await wait(20_000)
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
})

it('keeps a signed-in person signed in when the first replies are gateway errors', async () => {
  const user = { id: 'user-1', name: 'Taylor', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: '2026-11-01T12:00:00Z' }
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response('Bad gateway', { status: 502 })).mockResolvedValueOnce(new Response('Timeout', { status: 504 })).mockResolvedValue(json(200, user))
  vi.stubGlobal('fetch', fetchMock)
  const { WakingNotice, AuthProvider, useAuth } = await load()
  const Probe = () => { const { user: current, loading } = useAuth(); return <p>{loading ? 'checking' : current?.name ?? 'signed out'}</p> }
  render(<AuthProvider><Probe /><WakingNotice /></AuthProvider>)
  await wait(5_000)
  expect(screen.getByText('checking')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Waking up TalkBuddy')
  await wait(5_000)
  expect(screen.getByText('Taylor')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(3)
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
})

it('does not retry when the person is signed out, and gives up on a server that stays down', async () => {
  const fetchMock = vi.fn().mockResolvedValue(json(401, { detail: 'Not authenticated' }))
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const first = await load()
  const probe = (useAuth: typeof first.useAuth) => function Probe() { const { loading } = useAuth(); return <p>{loading ? 'checking' : 'done'}</p> }
  const Signed = probe(first.useAuth)
  render(<first.AuthProvider><Signed /></first.AuthProvider>)
  await wait(10)
  expect(screen.getByText('done')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  cleanup()
  fetchMock.mockImplementation(async () => new Response('', { status: 502 }))
  const second = await load()
  const Down = probe(second.useAuth)
  render(<second.AuthProvider><Down /></second.AuthProvider>)
  await wait(100_000)
  expect(screen.getByText('done')).toBeInTheDocument()
})

it('explains a gateway error on a form instead of a generic failure', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('Bad gateway', { status: 502 })))
  const { apiRequest } = await load()
  await expect(apiRequest('/api/auth/login', { method: 'POST', body: {} })).rejects.toThrow(/still waking up/)
})
