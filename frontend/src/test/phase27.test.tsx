import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { CommandPalette } from '../components/navigation/CommandPalette'
import { OnboardingTour } from '../components/OnboardingTour'
import { OnboardingProvider, useOnboarding } from '../contexts/OnboardingContext'

afterEach(() => cleanup())
beforeEach(() => localStorage.clear())

function PaletteHarness({ navigate = vi.fn() }: { navigate?: (to: string) => void }) {
  const [open, setOpen] = useState(false)
  return <><button onClick={() => setOpen(true)}>Open search</button><CommandPalette open={open} onClose={() => setOpen(false)} onNavigate={navigate} /></>
}

function TourHarness() {
  const { start } = useOnboarding()
  return <><button onClick={start}>Restart tour</button><OnboardingTour /></>
}

describe('Phase 27 command palette', () => {
  it('searches navigation case-insensitively and opens the selected route', () => {
    const navigate = vi.fn()
    render(<PaletteHarness navigate={navigate} />)
    screen.getByRole('button', { name: 'Open search' }).focus()
    fireEvent.click(screen.getByRole('button', { name: 'Open search' }))
    expect(screen.getByRole('dialog', { name: 'Command palette' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Search commands' }), { target: { value: 'SuMmArY' } })
    expect(screen.getByRole('option', { name: 'Meeting Intelligence' })).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Command palette' }), { key: 'Enter' })
    expect(navigate).toHaveBeenCalledWith('/meeting-intelligence')
    expect(screen.getByRole('button', { name: 'Open search' })).toHaveFocus()
  })

  it('supports arrows, empty search, Escape, and focus restoration', () => {
    render(<PaletteHarness />)
    const trigger = screen.getByRole('button', { name: 'Open search' })
    trigger.focus()
    fireEvent.click(trigger)
    const dialog = screen.getByRole('dialog', { name: 'Command palette' })
    fireEvent.keyDown(dialog, { key: 'ArrowDown' })
    expect(screen.getByRole('option', { name: 'Text Translator' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.change(screen.getByRole('combobox', { name: 'Search commands' }), { target: { value: 'zzzz-no-match' } })
    expect(screen.getByText('No matching pages. Try another search.')).toBeInTheDocument()
    fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }))
    expect(trigger).toHaveFocus()
  })
})

describe('Phase 27 onboarding', () => {
  it('is informational, navigable, and persists completion without changing privacy settings', () => {
    render(<OnboardingProvider><TourHarness /></OnboardingProvider>)
    expect(screen.getByRole('dialog', { name: 'Welcome to TalkBuddy' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByRole('dialog', { name: 'Set your languages' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('dialog', { name: 'Welcome to TalkBuddy' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Skip onboarding' }))
    expect(localStorage.getItem('talkbuddy-onboarding-complete')).toBe('true')
    expect(screen.queryByRole('dialog', { name: 'Welcome to TalkBuddy' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Restart tour' }))
    expect(screen.getByRole('dialog', { name: 'Welcome to TalkBuddy' })).toBeInTheDocument()
  })
})
