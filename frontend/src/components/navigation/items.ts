import { AudioLines, BookOpen, BookText, CircleHelp, Gauge, Languages, LayoutDashboard, Mic2, Settings2, Sparkles, UserRound } from 'lucide-react'

export const navigationSections = [
  { label: 'Workspace', items: [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/translate', label: 'Text Translator', icon: Languages },
    { to: '/microphone', label: 'Microphone', icon: Mic2 },
    { to: '/meeting', label: 'Live Meeting', icon: AudioLines },
    { to: '/meeting-intelligence', label: 'Meeting Intelligence', icon: Sparkles },
    { to: '/history', label: 'Translation History', icon: BookOpen },
    { to: '/glossary', label: 'Personal Glossary', icon: BookText },
  ] },
  { label: 'Preferences', items: [
    { to: '/diagnostics', label: 'Diagnostics', icon: Gauge },
    { to: '/settings', label: 'Settings', icon: Settings2 },
    { to: '/help', label: 'Help Center', icon: CircleHelp },
  ] },
  { label: 'Account', items: [
    { to: '/profile', label: 'Profile', icon: UserRound },
  ] },
] as const

export function currentPage(pathname: string, hash: string) {
  if (pathname === '/meeting-intelligence') return { title: 'Meeting Intelligence', parent: 'Workspace' }
  if (pathname === '/glossary') return { title: 'Personal Glossary', parent: 'Workspace' }
  if (pathname === '/diagnostics') return { title: 'Diagnostics', parent: 'Preferences' }
  if (pathname === '/profile') return { title: 'Profile', parent: 'Account' }
  if (pathname === '/help') return { title: 'Help Center', parent: 'Preferences' }
  if (pathname.startsWith('/history')) return pathname === '/history' ? { title: 'Translation History', parent: 'Workspace' } : { title: 'Session details', parent: 'Translation History' }
  if (pathname === '/settings') return hash === '#glossary' ? { title: 'Personal Glossary', parent: 'Settings' } : hash === '#account' ? { title: 'Profile', parent: 'Settings' } : { title: 'Settings', parent: 'Preferences' }
  if (pathname === '/meeting') return hash === '#intelligence' ? { title: 'Meeting Intelligence', parent: 'Live Meeting' } : hash === '#diagnostics' ? { title: 'Diagnostics', parent: 'Live Meeting' } : { title: 'Live Meeting', parent: 'Workspace' }
  if (pathname === '/microphone' || pathname === '/workspace') return hash === '#diagnostics' ? { title: 'Diagnostics', parent: 'Microphone' } : { title: 'Microphone', parent: 'Workspace' }
  if (pathname === '/translate') return { title: 'Text Translator', parent: 'Workspace' }
  return { title: 'Dashboard', parent: 'Workspace' }
}

export function isActive(to: string, pathname: string, hash: string) {
  if (to === '/meeting-intelligence') return pathname === to || (pathname === '/meeting' && hash === '#intelligence')
  if (to === '/diagnostics') return pathname === to || ((pathname === '/meeting' || pathname === '/microphone') && hash === '#diagnostics')
  if (to === '/glossary') return pathname === to || (pathname === '/settings' && hash === '#glossary')
  if (to === '/profile') return pathname === to || (pathname === '/settings' && hash === '#account')
  if (to === '/history') return pathname === '/history' || pathname.startsWith('/history/')
  if (to === '/microphone') return (pathname === '/microphone' || pathname === '/workspace') && hash !== '#diagnostics'
  const [path, anchor] = to.split('#')
  if (path !== pathname) return false
  if (anchor) return hash === `#${anchor}`
  return !hash || !['#intelligence', '#diagnostics', '#glossary', '#account'].includes(hash)
}
