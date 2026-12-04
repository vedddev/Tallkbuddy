import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider, useTheme } from '../contexts/ThemeContext'
import { Button, EmptyState, ErrorMessage, Input, Select, StatusIndicator, ToastRegion } from '../components/ui/Primitives'
import { Checkbox, Dropdown, IconButton, Tabs, Textarea, Toggle } from '../components/ui/Controls'

afterEach(() => { localStorage.clear(); document.documentElement.classList.remove('dark'); vi.unstubAllGlobals() })

function ThemeControls() {
  const { theme, toggle } = useTheme()
  return <button onClick={toggle}>{theme}</button>
}

function ResolvedTheme() {
  const { theme, preference } = useTheme()
  return <output>{preference}: {theme}</output>
}

describe('design system', () => {
  it('starts dark, switches theme, and persists the choice', () => {
    render(<ThemeProvider><ThemeControls /></ThemeProvider>)
    expect(screen.getByRole('button', { name: 'dark' })).toBeInTheDocument()
    expect(document.documentElement).toHaveClass('dark')
    fireEvent.click(screen.getByRole('button', { name: 'dark' }))
    expect(screen.getByRole('button', { name: 'light' })).toBeInTheDocument()
    expect(document.documentElement).not.toHaveClass('dark')
    expect(localStorage.getItem('talkbuddy-theme')).toBe('light')
  })

  it('follows system color changes when system preference is selected', () => {
    localStorage.setItem('talkbuddy-theme', 'system')
    const listeners = new Set<() => void>()
    const media = { matches: false, addEventListener: (_: string, listener: () => void) => { listeners.add(listener) }, removeEventListener: (_: string, listener: () => void) => { listeners.delete(listener) } }
    vi.stubGlobal('matchMedia', vi.fn(() => media))
    render(<ThemeProvider><ResolvedTheme /></ThemeProvider>)
    expect(screen.getByText('system: light')).toBeInTheDocument()
    act(() => { media.matches = true; listeners.forEach((listener) => listener()) })
    expect(screen.getByText('system: dark')).toBeInTheDocument()
    expect(document.documentElement).toHaveClass('dark')
  })

  it('associates input errors and select help with controls', () => {
    render(<><Input id="email" label="Email" error="Enter a valid email" /><Select id="language" label="Language" hint="Choose a target"><option value="hi">Hindi</option></Select></>)
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-describedby', 'email-help')
    expect(screen.getByRole('button', { name: /^Choose Language:/ })).toHaveAttribute('aria-describedby', 'language-help')
  })

  it('renders loading, empty, status, and error information semantically', () => {
    render(<><Button busy>Save</Button><StatusIndicator label="Connected" tone="success" /><EmptyState title="No sessions" description="Saved sessions appear here." /><ErrorMessage message="Connection lost" /></>)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByRole('status', { name: 'Connected' })).toBeInTheDocument()
    expect(screen.getByText('No sessions')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Connection lost')
  })

  it('dismisses a toast by id', () => {
    const dismiss = vi.fn()
    render(<ToastRegion messages={[{ id: 'one', text: 'Saved' }]} onDismiss={dismiss} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(dismiss).toHaveBeenCalledWith('one')
  })
})

it('labels interactive controls and supports keyboard tab changes', () => {
  const change = vi.fn()
  render(<><IconButton label="Close panel">×</IconButton><Textarea label="Notes" error="Required" />
    <Checkbox label="Remember layout" /><Toggle label="Enable previews" checked={false} onChange={change} />
    <Tabs label="Workspace views" value="first" onChange={change} items={[
      { id: 'first', label: 'First', content: 'First panel' }, { id: 'second', label: 'Second', content: 'Second panel' },
    ]} /></>)
  expect(screen.getByRole('button', { name: 'Close panel' })).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('checkbox', { name: 'Remember layout' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('switch', { name: 'Enable previews' }))
  expect(change).toHaveBeenCalledWith(true)
  fireEvent.keyDown(screen.getByRole('tab', { name: 'First' }), { key: 'ArrowRight' })
  expect(change).toHaveBeenCalledWith('second')
  expect(screen.getByRole('tab', { name: 'Second' })).toHaveFocus()
})

it('opens a keyboard accessible dropdown and closes it after selection', () => {
  const selected = vi.fn()
  render(<Dropdown label="Theme" items={[{ label: 'Dark', onSelect: selected }, { label: 'Light', onSelect: vi.fn() }]} />)
  const trigger = screen.getByRole('button', { name: 'Theme' })
  fireEvent.click(trigger)
  expect(screen.getByRole('menu', { name: 'Theme' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('menuitem', { name: 'Dark' }))
  expect(selected).toHaveBeenCalledOnce()
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  expect(trigger).toHaveFocus()
})
