import { expect, it } from 'vitest'
import { safeReturnPath } from '../lib/safeReturn'

it('preserves local implemented workspace destinations and legacy hashes', () => {
  expect(safeReturnPath('/dashboard')).toBe('/dashboard')
  expect(safeReturnPath('/workspace#meeting')).toBe('/workspace#meeting')
  expect(safeReturnPath('/history/123?offset=5')).toBe('/history/123?offset=5')
  expect(safeReturnPath('/meeting-intelligence')).toBe('/meeting-intelligence')
  expect(safeReturnPath('/glossary')).toBe('/glossary')
  expect(safeReturnPath('/diagnostics')).toBe('/diagnostics')
  expect(safeReturnPath('/profile')).toBe('/profile')
  expect(safeReturnPath('/help')).toBe('/help')
})

it('rejects external, malformed, and public login return destinations', () => {
  expect(safeReturnPath('//example.com/')).toBe('/dashboard')
  expect(safeReturnPath('https://example.com/')).toBe('/dashboard')
  expect(safeReturnPath('/\\example.com')).toBe('/dashboard')
  expect(safeReturnPath('/history/%5cexample.com')).toBe('/dashboard')
  expect(safeReturnPath('/history/%2f%2fexample.com')).toBe('/dashboard')
  expect(safeReturnPath('/dashboard\t')).toBe('/dashboard')
  expect(safeReturnPath('/dashboard%09')).toBe('/dashboard')
  expect(safeReturnPath('/dashboard?next=%5c%5cexample.com')).toBe('/dashboard')
  expect(safeReturnPath('/dashboard?bad=%zz')).toBe('/dashboard')
  expect(safeReturnPath('/login')).toBe('/dashboard')
  expect(safeReturnPath('/no-such-feature')).toBe('/dashboard')
})
