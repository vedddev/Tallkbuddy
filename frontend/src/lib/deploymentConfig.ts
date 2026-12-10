import vercel from '../../vercel.json'

/** Keep the direct WSS destination aligned with the same-origin HTTP proxy. */
export function validateVercelSplitHosting(wsOrigin: string | undefined, apiBase: string | undefined): void {
  const apiRewrite = vercel.rewrites.find((rewrite) => rewrite.source === '/api/:path*')
  if (!apiRewrite?.destination.startsWith('https://')) throw new Error('Vercel API rewrite must use HTTPS')
  const backendOrigin = new URL(apiRewrite.destination).origin
  if (wsOrigin !== backendOrigin) throw new Error('VITE_WS_ORIGIN must match the Vercel API rewrite origin')
  if (apiBase) throw new Error('VITE_API_BASE_URL must be unset for same-origin HTTP')
}
