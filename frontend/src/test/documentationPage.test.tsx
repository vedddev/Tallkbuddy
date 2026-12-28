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
  expect(await screen.findByRole('heading', { name: 'Everything You Need to Get Started' })).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Documentation navigation' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Explore All Topics' })).toBeInTheDocument()
  expect(document.title).toBe('Documentation | TalkBuddy')
  const topicSection = screen.getByRole('heading', { name: 'Explore All Topics' }).closest('section')!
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

it('switches theme, exposes mobile navigation, and keeps unavailable guides honest', async () => {
  window.history.pushState({}, '', '/docs')
  render(<App />)
  await screen.findByRole('heading', { name: 'Everything You Need to Get Started' })
  fireEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }))
  expect(localStorage.getItem('talkbuddy-theme')).toBe('light')
  fireEvent.click(screen.getByRole('button', { name: 'Open documentation menu' }))
  expect(screen.getByRole('navigation', { name: 'Mobile documentation navigation' })).toBeInTheDocument()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('navigation', { name: 'Mobile documentation navigation' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Open documentation menu' })).toHaveFocus()
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Documentation navigation' })).getByRole('link', { name: 'Changelog' }))
  expect(await screen.findByRole('heading', { name: 'Changelog', level: 1 })).toBeInTheDocument()
  expect(screen.getByText(/development milestones, not a claim/i)).toBeInTheDocument()
})

it('navigates from public docs to the landing page sections', async () => {
  window.history.pushState({}, '', '/docs')
  render(<App />)
  const nav = await screen.findByRole('navigation', { name: 'Documentation navigation' })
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
