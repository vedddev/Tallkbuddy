import { apiBase } from './api'

/** The URI carries only the backend origin; the code remains on the website. */
export function desktopLaunchUrl(): string {
  const url = new URL('talkbuddy://connect')
  url.searchParams.set('server', apiBase)
  return url.toString()
}

export function launchDesktopHelper(): void {
  window.location.assign(desktopLaunchUrl())
}
