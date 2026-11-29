import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { GlossarySettings } from '../components/GlossarySettings'
import { api } from '../lib/api'
import type { GlossaryEntry } from '../lib/types'

const first: GlossaryEntry = {
  id: 'entry-1', source_term: 'FastAPI', preferred_translation: 'फास्टएपीआई',
  source_language: 'en', target_language: 'hi', case_sensitive: false,
  created_at: '2026-11-21T00:00:00Z', updated_at: '2026-11-21T00:00:00Z',
}
afterEach(() => vi.restoreAllMocks())

it('adds a Unicode term with language and case options', async () => {
  vi.spyOn(api, 'glossary').mockResolvedValue({ total: 0, limit: 50, offset: 0, items: [] })
  const add = vi.spyOn(api, 'addGlossary').mockResolvedValue(first)
  render(<GlossarySettings />)
  expect(await screen.findByText('No glossary terms yet')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Source term'), { target: { value: 'FastAPI' } })
  fireEvent.change(screen.getByLabelText('Preferred translation'), { target: { value: 'फास्टएपीआई' } })
  fireEvent.change(screen.getByLabelText('Source language'), { target: { value: 'en' } })
  fireEvent.change(screen.getByLabelText('Target language'), { target: { value: 'hi' } })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Match case exactly' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add term' }))
  await waitFor(() => expect(add).toHaveBeenCalledWith({
    source_term: 'FastAPI', preferred_translation: 'फास्टएपीआई',
    source_language: 'en', target_language: 'hi', case_sensitive: true,
  }))
})

it('searches loaded terms and edits and deletes an owned entry', async () => {
  vi.spyOn(api, 'glossary').mockResolvedValue({ total: 1, limit: 50, offset: 0, items: [first] })
  const update = vi.spyOn(api, 'updateGlossary').mockResolvedValue({ ...first, preferred_translation: 'FastAPI' })
  const remove = vi.spyOn(api, 'deleteGlossary').mockResolvedValue(undefined)
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  render(<GlossarySettings />)
  expect(await screen.findByText(/FastAPI/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Search loaded terms'), { target: { value: 'missing' } })
  expect(screen.getByText('No matching terms')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Search loaded terms'), { target: { value: 'FastAPI' } })
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  fireEvent.change(screen.getByLabelText('Preferred translation'), { target: { value: 'FastAPI' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save term' }))
  await waitFor(() => expect(update).toHaveBeenCalledWith('entry-1', expect.objectContaining({ preferred_translation: 'FastAPI' })))
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(remove).toHaveBeenCalledWith('entry-1'))
})

it('reports loading and mutation errors without losing the form', async () => {
  vi.spyOn(api, 'glossary').mockResolvedValue({ total: 0, limit: 50, offset: 0, items: [] })
  vi.spyOn(api, 'addGlossary').mockRejectedValue(new Error('Glossary term already exists'))
  render(<GlossarySettings />)
  expect(screen.getByText('Loading glossary…')).toBeInTheDocument()
  await screen.findByText('No glossary terms yet')
  fireEvent.change(screen.getByLabelText('Source term'), { target: { value: 'API' } })
  fireEvent.change(screen.getByLabelText('Preferred translation'), { target: { value: 'एपीआई' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add term' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Glossary term already exists')
  expect(screen.getByLabelText('Source term')).toHaveValue('API')
})
