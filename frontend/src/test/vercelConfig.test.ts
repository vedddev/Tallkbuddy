import { describe, expect, it } from 'vitest'
import config from '../../vercel.json'
import { validateVercelSplitHosting } from '../lib/deploymentConfig'

describe('static Vercel split-host configuration', () => {
  it('proxies HTTP API to the approved Render host before SPA fallback', () => {
    expect(config.rewrites).toEqual([
      { source: '/api/:path*', destination: 'https://tallkbuddy-1.onrender.com/api/:path*' },
      { source: '/(.*)', destination: '/index.html' },
    ])
    expect(config.headers).toContainEqual({
      source: '/(.*)',
      headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }],
    })
  })

  it('requires direct WSS to match the HTTP rewrite without changing same-origin API calls', () => {
    expect(() => validateVercelSplitHosting('https://tallkbuddy-1.onrender.com', undefined)).not.toThrow()
    expect(() => validateVercelSplitHosting(undefined, undefined)).toThrow(/VITE_WS_ORIGIN/)
    expect(() => validateVercelSplitHosting('https://other.example', undefined)).toThrow(/VITE_WS_ORIGIN/)
    expect(() => validateVercelSplitHosting('http://tallkbuddy-1.onrender.com', undefined)).toThrow(/VITE_WS_ORIGIN/)
    expect(() => validateVercelSplitHosting('https://tallkbuddy-1.onrender.com', 'https://tallkbuddy-1.onrender.com')).toThrow(/VITE_API_BASE_URL/)
  })
})
