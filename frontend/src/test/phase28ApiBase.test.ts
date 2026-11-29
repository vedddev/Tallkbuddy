import { expect, it } from 'vitest'
import { resolveApiBase } from '../lib/api'

it('enforces same-origin API configuration in production', () => {
  expect(resolveApiBase(undefined, 'https://talkbuddy.example', true)).toBe('https://talkbuddy.example')
  expect(resolveApiBase('https://talkbuddy.example', 'https://talkbuddy.example', true)).toBe('https://talkbuddy.example')
  expect(() => resolveApiBase('https://other.example', 'https://talkbuddy.example', true)).toThrow('Production API must use the page origin')
  expect(resolveApiBase('http://127.0.0.1:8000', 'http://127.0.0.1:5173', false)).toBe('http://127.0.0.1:8000')
})
