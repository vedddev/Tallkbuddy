// Build-time configuration. RENDER_BACKEND_ORIGIN is an origin, never a secret.
// Keep the frontend's HTTP API same-origin so session and CSRF cookies remain
// first-party. The direct WebSocket uses a separate one-use authorization ticket.
const raw = process.env.RENDER_BACKEND_ORIGIN
if (!raw) throw new Error('RENDER_BACKEND_ORIGIN must be configured for Vercel')
const backend = new URL(raw)
if (backend.protocol !== 'https:' || backend.username || backend.password ||
    backend.pathname !== '/' || backend.search || backend.hash ||
    ['localhost', '127.0.0.1', '0.0.0.0'].includes(backend.hostname)) {
  throw new Error('RENDER_BACKEND_ORIGIN must be one HTTPS origin')
}
if (process.env.VITE_WS_ORIGIN !== backend.origin) {
  throw new Error('VITE_WS_ORIGIN must exactly match RENDER_BACKEND_ORIGIN')
}
if (process.env.VITE_API_BASE_URL) {
  throw new Error('VITE_API_BASE_URL must be unset for same-origin HTTP')
}

export const config = {
  framework: 'vite',
  rewrites: [
    { source: '/api/:path*', destination: `${backend.origin}/api/:path*` },
    { source: '/(.*)', destination: '/index.html' },
  ],
  headers: [{ source: '/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }] }],
}
