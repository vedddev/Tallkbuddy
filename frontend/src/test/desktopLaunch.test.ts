import { expect, it } from 'vitest'
import { desktopLaunchUrl } from '../lib/desktopLaunch'

it('keeps pairing codes and browser credentials out of the native launch URL', () => {
  const parsed = new URL(desktopLaunchUrl())
  expect(parsed.protocol).toBe('talkbuddy:')
  expect(parsed.host).toBe('connect')
  expect([...parsed.searchParams.keys()]).toEqual(['server'])
  expect(parsed.toString()).not.toMatch(/code|cookie|token|password/i)
})

it('launches the helper against the direct HTTPS backend for split hosting', () => {
  const parsed = new URL(desktopLaunchUrl('https://tallkbuddy-1.onrender.com', 'https://tallkbuddy.vercel.app', true))
  expect(parsed.searchParams.get('server')).toBe('https://tallkbuddy-1.onrender.com')
  expect(parsed.toString()).not.toContain('vercel.app')
})

it('rejects unsafe production backend origins before launching', () => {
  expect(() => desktopLaunchUrl('http://localhost:8000', 'https://tallkbuddy.vercel.app', true)).toThrow()
  expect(() => desktopLaunchUrl('https://user:secret@backend.example', 'https://tallkbuddy.vercel.app', true)).toThrow()
  expect(() => desktopLaunchUrl('https://backend.example/ws', 'https://tallkbuddy.vercel.app', true)).toThrow()
})

it('uses the direct development backend instead of the Vite page origin', () => {
  const parsed = new URL(desktopLaunchUrl(undefined, 'http://127.0.0.1:5173', false, 'http://127.0.0.1:8000'))
  expect(parsed.searchParams.get('server')).toBe('http://127.0.0.1:8000')
})

it('rejects credential-bearing and remote HTTP development targets', () => {
  expect(() => desktopLaunchUrl(undefined, 'http://127.0.0.1:5173', false, 'http://user:pass@127.0.0.1:8000')).toThrow()
  expect(() => desktopLaunchUrl(undefined, 'http://127.0.0.1:5173', false, 'http://backend.example')).toThrow()
})
