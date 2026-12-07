import { expect, it } from 'vitest'
import { desktopLaunchUrl } from '../lib/desktopLaunch'

it('keeps pairing codes and browser credentials out of the native launch URL', () => {
  const parsed = new URL(desktopLaunchUrl())
  expect(parsed.protocol).toBe('talkbuddy:')
  expect(parsed.host).toBe('connect')
  expect([...parsed.searchParams.keys()]).toEqual(['server'])
  expect(parsed.toString()).not.toMatch(/code|cookie|token|password/i)
})
