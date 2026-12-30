import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { ThemeProvider } from '../contexts/ThemeContext'

const { logout } = vi.hoisted(() => ({ logout: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { name: 'Taylor', email: 'taylor@example.com' }, logout }),
}))

function renderShell(path = '/dashboard') {
  return render(<ThemeProvider><MemoryRouter initialEntries={[path]}><AppShell><h1>Current content</h1><section id="meeting">Meeting section</section><section id="translate">Translation section</section></AppShell></MemoryRouter></ThemeProvider>)
}

beforeEach(() => { localStorage.clear(); logout.mockClear(); window.history.pushState({}, '', '/') })
afterEach(() => { cleanup(); document.documentElement.classList.remove('dark'); document.body.style.overflow = '' })

describe('application shell', () => {
  it('links to existing workspace sections and highlights the active location', () => {
    renderShell()
    const nav = screen.getByRole('navigation', { name: 'Primary navigation' })
    expect(nav.querySelectorAll('a')).toHaveLength(11)
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard')
    expect(screen.getByRole('link', { name: 'Text Translator' })).toHaveAttribute('href', '/translate')
    expect(screen.getByRole('link', { name: 'Personal Glossary' })).toHaveAttribute('href', '/glossary')
    expect(screen.getByRole('link', { name: 'Live Meeting' })).toHaveAttribute('href', '/meeting')
    fireEvent.click(screen.getByRole('link', { name: 'Live Meeting' }))
    expect(screen.getByRole('link', { name: 'Live Meeting' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText('Live Meeting', { selector: 'header span' })).toBeInTheDocument()
  })

  it('collapses the desktop sidebar and persists that preference', () => {
    renderShell()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false')
    expect(localStorage.getItem('talkbuddy-sidebar-collapsed')).toBe('true')
  })

  it('keeps diagnostics in microphone mode without changing the audio source', () => {
    renderShell('/microphone')
    expect(screen.getByRole('link', { name: 'Diagnostics' })).toHaveAttribute('href', '/diagnostics')
    fireEvent.click(screen.getByRole('link', { name: 'Diagnostics' }))
    expect(screen.getByRole('link', { name: 'Diagnostics' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText('Diagnostics', { selector: 'header span' })).toBeInTheDocument()
  })

  it('highlights dedicated navigation for legacy embedded anchors', () => {
    renderShell('/meeting#intelligence')
    expect(screen.getByRole('link', { name: 'Meeting Intelligence' })).toHaveAttribute('aria-current', 'page')
  })

  it('opens the mobile drawer, closes it on navigation and Escape, and restores focus', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    renderShell()
    const trigger = screen.getByRole('button', { name: 'Open navigation' })
    fireEvent.click(trigger)
    expect(screen.getByRole('dialog', { name: 'Navigation drawer' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close navigation' })).toHaveFocus()
    screen.getByRole('link', { name: 'TalkBuddy home' }).focus()
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Navigation drawer' }), { key: 'Tab', shiftKey: true })
    expect(screen.getAllByRole('button', { name: 'Sign out' })[0]).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Navigation drawer' }), { key: 'Tab' })
    expect(screen.getByRole('link', { name: 'TalkBuddy home' })).toHaveFocus()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Navigation drawer' })).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('link', { name: 'Text Translator' }))
    expect(screen.queryByRole('dialog', { name: 'Navigation drawer' })).not.toBeInTheDocument()
    expect(document.getElementById('main-content')).toHaveFocus()
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
  })

  it('switches theme in one click and signs out through the profile menu', async () => {
    renderShell()
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }))
    expect(localStorage.getItem('talkbuddy-theme')).toBe('light')
    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }))
    expect(localStorage.getItem('talkbuddy-theme')).toBe('dark')
    fireEvent.click(screen.getByRole('button', { name: 'User profile' }))
    expect(screen.getByText('taylor@example.com', { selector: 'div.absolute p' })).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[1])
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('opens the grouped command palette with Ctrl+K and restores focus on Escape', () => {
    renderShell()
    const trigger = screen.getByRole('button', { name: 'Open command palette' })
    expect(trigger).toHaveClass('flex', 'h-9', 'md:w-[240px]')
    expect(trigger).toHaveTextContent('Search anything...')
    expect(trigger.querySelector('kbd')).toHaveTextContent('Ctrl K')
    trigger.focus()
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })
    expect(screen.getByRole('dialog', { name: 'Command palette' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Workspace' })).toBeInTheDocument()
    fireEvent(screen.getByRole('dialog', { name: 'Command palette' }), new Event('cancel', { bubbles: true, cancelable: true }))
    expect(trigger).toHaveFocus()
  })

  it('shows the macOS shortcut in the compact search trigger', () => {
    Object.defineProperty(navigator, 'platform', { configurable: true, value: 'MacIntel' })
    try {
      renderShell()
      const trigger = screen.getByRole('button', { name: 'Open command palette' })
      expect(trigger.querySelector('kbd')).toHaveTextContent('⌘ K')
      fireEvent.click(trigger)
      expect(screen.getByRole('dialog', { name: 'Command palette' })).toBeInTheDocument()
    } finally {
      Reflect.deleteProperty(navigator, 'platform')
    }
  })
})
