const allowed = new Set(['/dashboard', '/overview', '/translate', '/microphone', '/meeting', '/meeting-intelligence', '/history', '/glossary', '/diagnostics', '/profile', '/help', '/settings', '/workspace'])

/** Keep post-login navigation on an implemented, local workspace route. */
export function safeReturnPath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/dashboard'
  try {
    const url = new URL(value, window.location.origin)
    if (url.origin !== window.location.origin) return '/dashboard'
    // History detail IDs contain only ASCII letters, digits and hyphens. Reject
    // encoded separators/backslashes before passing a path to React Router.
    if (!allowed.has(url.pathname) && !/^\/history\/[A-Za-z0-9-]+$/.test(url.pathname)) return '/dashboard'
    return `${url.pathname}${url.search}${url.hash}`
  } catch { return '/dashboard' }
}
