import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { WorkspaceErrorBoundary } from '../components/WorkspaceErrorBoundary'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

function Broken(): React.ReactNode { throw new Error('private content must not appear in UI') }

it('shows a safe recovery state and resets when navigation changes', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const view = render(<WorkspaceErrorBoundary route="/meeting"><Broken /></WorkspaceErrorBoundary>)
  expect(screen.getByRole('alert')).toHaveTextContent('This workspace could not be displayed')
  expect(screen.getByRole('alert')).not.toHaveTextContent('private content')
  view.rerender(<WorkspaceErrorBoundary route="/dashboard"><p>Dashboard restored</p></WorkspaceErrorBoundary>)
  expect(screen.getByText('Dashboard restored')).toBeInTheDocument()
})
