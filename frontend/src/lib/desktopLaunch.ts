import { resolveWebSocketOrigin } from './socket'

/** The URI carries only the backend origin; the code remains on the website. */
export function desktopLaunchUrl(
  configuredOrigin = import.meta.env.VITE_WS_ORIGIN?.trim(),
  pageOrigin = window.location.origin,
  production = import.meta.env.PROD,
  developmentBackend = import.meta.env.VITE_BACKEND_URL?.trim() || 'http://127.0.0.1:8000',
): string {
  const url = new URL('talkbuddy://connect')
  // The HTTP API is same-origin through Vercel, but the native helper needs
  // direct WSS and authenticated control requests to the backend itself.
  const candidate = configuredOrigin || (production ? pageOrigin : developmentBackend)
  const parsed = new URL(candidate)
  if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash ||
      !['http:', 'https:'].includes(parsed.protocol) ||
      (parsed.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname))) {
    throw new Error('Native backend must be a credential-free HTTPS origin or local development loopback')
  }
  const backendOrigin = resolveWebSocketOrigin(candidate, pageOrigin, production)
  url.searchParams.set('server', backendOrigin)
  return url.toString()
}

export function launchDesktopHelper(): void {
  window.location.assign(desktopLaunchUrl())
}
