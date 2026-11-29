import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../lib/api'
import { loadSavedTranscript } from '../pages/MeetingIntelligencePage'
import type { SessionDetail, TranslationMessage, TranslationSession } from '../lib/types'

afterEach(() => vi.restoreAllMocks())

const session = { id: 'session-1', title: null, source_language: 'en', target_language: 'hi', started_at: '2026-01-01T00:00:00Z', ended_at: null } as TranslationSession
const message = (index: number): TranslationMessage => ({ id: String(index), original_text: `phrase ${index}`, translated_text: `वाक्य ${index}`, detected_language: 'en', created_at: '2026-01-01T00:00:00Z' })
const detail = (offset: number, total: number): SessionDetail => ({ session, messages: { total, offset, limit: 100, items: Array.from({ length: Math.min(100, total - offset) }, (_, index) => message(offset + index)) } })

it('assembles saved transcript pages in order with honest complete coverage', async () => {
  const read = vi.spyOn(api, 'session').mockImplementation(async (_, offset) => detail(offset ?? 0, 120))
  const snapshot = await loadSavedTranscript('session-1')
  expect(read).toHaveBeenCalledTimes(2)
  expect(snapshot?.entries).toHaveLength(120)
  expect(snapshot?.entries[119].order).toBe(120)
  expect(snapshot?.truncated).toBe(0)
  expect(snapshot?.entries.every((entry) => entry.startMs === null && entry.endMs === null)).toBe(true)
})

it('bounds saved transcript assembly and explicitly counts omitted phrases', async () => {
  const read = vi.spyOn(api, 'session').mockImplementation(async (_, offset) => detail(offset ?? 0, 350))
  const snapshot = await loadSavedTranscript('session-1')
  expect(read).toHaveBeenCalledTimes(3)
  expect(snapshot?.entries).toHaveLength(300)
  expect(snapshot?.truncated).toBe(50)
})
