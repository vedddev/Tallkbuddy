import { apiBase } from './api'

/** The URI carries only a short-lived, single-use code; never a browser cookie. */
export function launchDesktopHelper(code: string): void {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(code)) throw new Error('Invalid desktop launch code.')
  const url = new URL('talkbuddy://connect')
  url.searchParams.set('code', code)
  url.searchParams.set('server', apiBase)
  window.location.assign(url.toString())
}
