const allowed = new Set(['/dashboard', '/overview', '/translate', '/microphone', '/meeting', '/meeting-intelligence', '/history', '/glossary', '/diagnostics', '/profile', '/help', '/settings', '/workspace'])

/** Keep post-login navigation on an implemented, local workspace route. */
export function safeReturnPath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/dashboard'
  try {
    const url = new URL(value, window.location.origin)
    if (url.origin !== window.location.origin) return '/dashboard'
    if (!allowed.has(url.pathname) && !/^\/history\/[^/]+$/.test(url.pathname)) return '/dashboard'
    return `${url.pathname}${url.search}${url.hash}`
  } catch { return '/dashboard' }
}
