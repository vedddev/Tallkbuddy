import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../App'
import { TalkBuddyLoader } from '../components/TalkBuddyLoader'
import { loaderFrameAt } from '../lib/loaderMotion'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.pushState({}, '', '/') })

it('turns the ball into the logo through a continuous two-second bounce', () => {
  const ground = loaderFrameAt(0)
  const rise = loaderFrameAt(500)
  const apex = loaderFrameAt(1000)
  const descent = loaderFrameAt(1500)
  expect(ground).toEqual(loaderFrameAt(2000))
  expect(ground.color).toBe('rgb(7 7 8)')
  expect(apex.color).toBe('rgb(106 61 240)')
  expect(apex.morph).toBe(1)
  expect(ground.morph).toBe(0)
  expect(ground.height).toBe(0)
  expect(apex.height).toBe(1)
  expect(rise.height).toBe(descent.height)
  expect(rise.path).toBe(descent.path)
  expect(ground.path.match(/ C /g)).toHaveLength(32)
  expect(apex.path.match(/ C /g)).toHaveLength(32)
  expect(apex.shadowOpacity).toBeLessThan(ground.shadowOpacity)
  expect(apex.shadowHeight).toBeLessThan(ground.shadowHeight)
})

it('cancels the scheduled frame on unmount and has no visible loading text', () => {
  const scheduled = new Map<number, FrameRequestCallback>()
  const cancel = vi.fn((id: number) => { scheduled.delete(id) })
  let nextId = 0
  vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
    const id = ++nextId
    scheduled.set(id, callback)
    return id
  }))
  vi.stubGlobal('cancelAnimationFrame', cancel)
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
  const view = render(<TalkBuddyLoader label="Checking your session" fullPage />)
  expect(screen.getByRole('status', { name: 'Checking your session' })).toBeInTheDocument()
  expect(screen.queryByText('Checking your session')).not.toBeInTheDocument()
  expect(scheduled.size).toBe(1)
  const first = [...scheduled.values()][0]
  first(0)
  expect(scheduled.size).toBe(2)
  view.unmount()
  expect(cancel).toHaveBeenCalled()
  expect(scheduled.has(nextId)).toBe(false)
})

it('shows the finished logo and schedules no frames for reduced motion', () => {
  const schedule = vi.fn()
  vi.stubGlobal('requestAnimationFrame', schedule)
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
  const view = render(<TalkBuddyLoader />)
  const mark = view.container.querySelector('svg g path')
  expect(mark?.getAttribute('fill')).toBe('rgb(106 61 240)')
  expect(view.container.querySelector('svg g g')).toHaveAttribute('opacity', '1')
  expect(schedule).not.toHaveBeenCalled()
})

it('shows the full-page mark during session lookup and removes it as soon as lookup finishes', async () => {
  window.history.pushState({}, '', '/dashboard')
  let resolveLookup: (value: unknown) => void = () => undefined
  const lookup = new Promise((resolve) => { resolveLookup = resolve })
  vi.stubGlobal('fetch', vi.fn().mockReturnValue(lookup))
  render(<App />)
  expect(screen.getByRole('status', { name: 'Checking your session' })).toBeInTheDocument()
  resolveLookup({ ok: false, status: 401, json: async () => ({ detail: 'Not authenticated' }) })
  expect(await screen.findByRole('heading', { name: 'Good to have you back.' })).toBeInTheDocument()
  expect(screen.queryByRole('status', { name: 'Checking your session' })).not.toBeInTheDocument()
})
