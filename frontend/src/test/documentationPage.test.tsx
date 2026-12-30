import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../App'
import { api, ApiError } from '../lib/api'
import { documentationTopics, findDocumentationTopic, searchDocumentation } from '../lib/documentation'
import { apiLanguages } from '../lib/languageRegistry'

beforeEach(() => {
  vi.spyOn(api, 'me').mockRejectedValue(new ApiError(401, 'Not authenticated'))
  vi.stubGlobal('scrollTo', vi.fn())
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); window.history.pushState({}, '', '/') })

it('opens public documentation with twelve working topic cards and no provider request', async () => {
  const translate = vi.spyOn(api, 'translateText')
  window.history.pushState({}, '', '/docs')
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Everything you need to get started' })).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Explore all topics' })).toBeInTheDocument()
  expect(document.title).toBe('Documentation | TalkBuddy')
  const topicSection = screen.getByRole('heading', { name: 'Explore all topics' }).closest('section')!
  for (const topic of documentationTopics) {
    expect(findDocumentationTopic(topic.slug)).toBe(topic)
    expect(within(topicSection).getByRole('link', { name: new RegExp(topic.title, 'i') })).toHaveAttribute('href', `/docs/${topic.slug}`)
  }
  expect(translate).not.toHaveBeenCalled()
})

it('searches guide content with keyboard navigation and opens the matching article', async () => {
  window.history.pushState({}, '', '/docs')
  render(<App />)
  const search = await screen.findByRole('searchbox', { name: 'Search documentation' })
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
  expect(search).toHaveFocus()
  fireEvent.change(search, { target: { value: 'pairing dialog' } })
  expect(searchDocumentation('pairing dialog').map((topic) => topic.slug)).toContain('native-helper')
  expect(within(screen.getByRole('listbox', { name: 'Documentation search results' })).getByRole('option', { name: /Native Helper/ })).toBeInTheDocument()
  fireEvent.keyDown(search, { key: 'Enter' })
  expect(await screen.findByRole('heading', { name: 'Native Helper', level: 1 })).toBeInTheDocument()
  expect(window.location.pathname).toBe('/docs/native-helper')
})

it('opens direct article URLs, popular anchors, code copy, and previous/next guides', async () => {
  window.history.pushState({}, '', '/docs/native-helper')
  const copy = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } })
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Native Helper', level: 1 })).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Article pagination' })).toHaveTextContent('Getting Started')
  expect(screen.getByRole('navigation', { name: 'Article pagination' })).toHaveTextContent('Live Meeting')
  fireEvent.click(screen.getByRole('button', { name: 'Copy command' }))
  await waitFor(() => expect(copy).toHaveBeenCalledWith(expect.stringContaining('--register-protocol')))
  expect(screen.getByText('Copied')).toBeInTheDocument()
})

it('keeps the shared menu keyboard friendly and unavailable guides honest', async () => {
  window.history.pushState({}, '', '/docs')
  render(<App />)
  await screen.findByRole('heading', { name: 'Everything you need to get started' })
  const menu = screen.getByRole('button', { name: 'Toggle menu' })
  fireEvent.click(menu)
  expect(menu).toHaveAttribute('aria-expanded', 'true')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(menu).toHaveAttribute('aria-expanded', 'false')
  expect(menu).toHaveFocus()
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Reference' })).getByRole('link', { name: 'Changelog' }))
  expect(await screen.findByRole('heading', { name: 'Changelog', level: 1 })).toBeInTheDocument()
  expect(screen.getByText(/development milestones, not a claim/i)).toBeInTheDocument()
})

it('offers a way back from an unknown guide', async () => {
  window.history.pushState({}, '', '/docs/no-such-guide')
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Guide not found' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('link', { name: 'Explore all topics' }))
  expect(await screen.findByRole('heading', { name: 'Everything you need to get started' })).toBeInTheDocument()
})

it('starts each guide at the top', async () => {
  window.history.pushState({}, '', '/docs/getting-started')
  render(<App />)
  const pager = await screen.findByRole('navigation', { name: 'Article pagination' })
  vi.mocked(window.scrollTo).mockClear()
  fireEvent.click(within(pager).getByRole('link', { name: /Native Helper/ }))
  expect(await screen.findByRole('heading', { name: 'Native Helper', level: 1 })).toBeInTheDocument()
  expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' })
})

it('navigates from public docs to the landing page sections', async () => {
  window.history.pushState({}, '', '/docs')
  render(<App />)
  const nav = await screen.findByRole('navigation', { name: 'Main navigation' })
  fireEvent.click(within(nav).getByRole('link', { name: 'Features' }))
  await waitFor(() => expect(window.location.pathname).toBe('/'))
  expect(window.location.hash).toBe('#features')
  expect(await screen.findByRole('heading', { name: 'For calls, videos and the notes afterwards' })).toBeInTheDocument()
})

it('lists language options from the shared registry rather than a second hardcoded list', async () => {
  window.history.pushState({}, '', '/docs/supported-languages')
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Supported Languages', level: 1 })).toBeInTheDocument()
  const section = screen.getByRole('heading', { name: 'Available language options' }).closest('section')!
  const names = within(within(section).getByRole('list')).getAllByRole('listitem').map((item) => item.querySelector('strong')?.textContent)
  expect(names).toEqual(apiLanguages.map((language) => language.name))
})
