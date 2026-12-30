import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { GroqKeyCard } from '../components/GroqKeyCard'
import { api } from '../lib/api'

const key = 'gsk_exampleexampleexample1234'
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('checks and saves a key, then forgets it and shows only the ending', async () => {
  vi.spyOn(api, 'groqKey').mockResolvedValue({ available: true, last4: null })
  const save = vi.spyOn(api, 'saveGroqKey').mockRejectedValueOnce(new Error("Groq didn't accept this key.")).mockResolvedValue({ available: true, last4: '1234' })
  const { container } = render(<GroqKeyCard />)
  const field = await screen.findByLabelText('Groq API key')
  expect(field).toHaveAttribute('type', 'password')
  expect(screen.getByRole('button', { name: 'Check and save' })).toBeDisabled()
  fireEvent.change(field, { target: { value: ` ${key} ` } })
  fireEvent.click(screen.getByRole('button', { name: 'Check and save' }))
  expect(await screen.findByText("Groq didn't accept this key.")).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Check and save' }))
  expect(await screen.findByText('Using your key ending in 1234')).toBeInTheDocument()
  expect(save).toHaveBeenLastCalledWith(key)
  expect(container.innerHTML).not.toContain(key)
  fireEvent.click(screen.getByRole('button', { name: 'Replace key' }))
  expect(screen.getByLabelText('Groq API key')).toHaveValue('')
})

it('removes a key only after confirmation', async () => {
  vi.spyOn(api, 'groqKey').mockResolvedValue({ available: true, last4: '1234' })
  const remove = vi.spyOn(api, 'removeGroqKey').mockResolvedValue(undefined)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
  render(<GroqKeyCard />)
  fireEvent.click(await screen.findByRole('button', { name: 'Remove key' }))
  expect(remove).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Remove key' }))
  expect(await screen.findByLabelText('Groq API key')).toBeInTheDocument()
  expect(confirm).toHaveBeenCalledTimes(2)
})

it('stays hidden while the server has the feature turned off', async () => {
  const load = vi.spyOn(api, 'groqKey').mockResolvedValue({ available: false, last4: null })
  const { container } = render(<GroqKeyCard />)
  await waitFor(() => expect(load).toHaveBeenCalled())
  expect(container).toBeEmptyDOMElement()
})
