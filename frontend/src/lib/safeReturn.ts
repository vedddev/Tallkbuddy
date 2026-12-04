const allowed = new Set(['/dashboard', '/overview', '/translate', '/microphone', '/meeting', '/meeting-intelligence', '/history', '/glossary', '/diagnostics', '/profile', '/help', '/settings', '/workspace'])

/** Keep post-login navigation on an implemented, local workspace route. */
export function safeReturnPath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') ||
      /[\\\u0000-\u001f\u007f]/.test(value) || /%(?:0[0-9a-f]|1[0-9a-f]|5c|7f)/i.test(value) ||
      /%(?![0-9a-f]{2})/i.test(value)) return '/dashboard'
  try {
    const url = new URL(value, window.location.origin)
    if (url.origin !== window.location.origin) return '/dashboard'
    // History detail IDs contain only ASCII letters, digits and hyphens. Reject
    // encoded separators/backslashes before passing a path to React Router.
    if (!allowed.has(url.pathname) && !/^\/history\/[A-Za-z0-9-]+$/.test(url.pathname)) return '/dashboard'
    return `${url.pathname}${url.search}${url.hash}`
  } catch { return '/dashboard' }
}
