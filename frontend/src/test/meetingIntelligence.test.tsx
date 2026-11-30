import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MeetingIntelligence } from '../components/MeetingIntelligence'
import { api } from '../lib/api'
import { meetingReportPrintHtml, meetingReportText, meetingSnapshot, type MeetingReport } from '../lib/meetingIntelligence'
import type { TranscriptEntry, TranscriptSession } from '../lib/transcriptExport'

afterEach(() => vi.restoreAllMocks())

const session: TranscriptSession = { id: '11111111-1111-4111-8111-111111111111', startedAt: '2026-11-28T10:00:00Z', sourceLanguage: 'auto', targetLanguage: 'hi' }
const entries: TranscriptEntry[] = [
  { sessionId: session.id, order: 2, original: 'Alice will prepare notes.', translated: 'ऐलिस नोट्स बनाएगी।', sourceLanguage: 'en', targetLanguage: 'hi', startMs: 1000, endMs: 2000 },
  { sessionId: session.id, order: 1, original: 'Welcome.', translated: 'स्वागत है।', sourceLanguage: 'en', targetLanguage: 'hi', startMs: 0, endMs: 800 },
  { sessionId: 'other-session', order: 3, original: 'Private phrase.', translated: 'गुप्त', sourceLanguage: 'en', targetLanguage: 'hi', startMs: null, endMs: null },
]
const report: MeetingReport = {
  session_id: session.id, summary_language: 'hi', generated_at: '2026-11-28T10:01:00Z',
  meeting_title: 'योजना', executive_summary: 'ऐलिस नोट्स बनाएगी।', executive_summary_references: [2],
  key_points: [{ text: 'नोट्स तैयार होंगे', references: [2] }], decisions: [],
  action_items: [{ task: 'नोट्स तैयार करें', owner: 'Alice', deadline: null, classification: 'explicit', references: [2] }],
  unresolved_questions: [], recommendations: [{ text: 'नोट्स जाँचें', references: [2] }],
  coverage: { total_phrases: 2, covered_phrases: 2, omitted_phrases: 0, complete: true, selection: 'original' }, ai_generated: true,
}

it('snapshots only finalized current-session phrases in order, without doubling bilingual entries', () => {
  const snapshot = meetingSnapshot(session, entries, 'bilingual', 4)
  expect(snapshot.phrases.map((phrase) => phrase.order)).toEqual([1, 2])
  expect(snapshot.phrases.every((phrase) => phrase.is_final)).toBe(true)
  expect(JSON.stringify(snapshot)).not.toContain('Private phrase')
  expect(snapshot.omitted_before).toBe(4)
})

it('exports Unicode TXT, Markdown and escaped print HTML locally', () => {
  expect(meetingReportText(report, 'txt')).toContain('ऐलिस नोट्स बनाएगी।')
  expect(meetingReportText(report, 'md')).toContain('## AI-generated follow-up recommendations')
  expect(meetingReportPrintHtml({ ...report, meeting_title: '<script>alert(1)</script>' })).toContain('&lt;script&gt;')
  expect(meetingReportPrintHtml(report)).toContain('Noto Sans Devanagari')
})

it('generates only on click and allows grounded Q&A without storing history', async () => {
  const summarize = vi.spyOn(api, 'summarizeMeeting').mockResolvedValue(report)
  const ask = vi.spyOn(api, 'askMeeting').mockResolvedValue({ answer: 'Alice', references: [2], answerable: true, coverage: report.coverage, ai_generated: true })
  render(<MeetingIntelligence session={session} entries={entries} truncated={4} />)
  expect(summarize).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Summary language'), { target: { value: 'mr' } })
  fireEvent.change(screen.getByLabelText('Transcript content for summary'), { target: { value: 'bilingual' } })
  fireEvent.click(screen.getByRole('button', { name: 'Generate Summary' }))
  await waitFor(() => expect(screen.getByText('योजना')).toBeInTheDocument())
  expect(summarize.mock.calls[0][0].phrases).toHaveLength(2)
  expect(summarize.mock.calls[0][1]).toBe('mr')
  expect(summarize.mock.calls[0][0]).toMatchObject({ selection: 'bilingual', omitted_before: 4 })
  expect(screen.getByText(/phrases are not in this snapshot/)).toBeInTheDocument()
  expect(screen.getByText(/Reports and questions stay in this page/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('tab', { name: 'Ask AI' }))
  fireEvent.change(screen.getByLabelText('Ask about this meeting'), { target: { value: 'Who prepares notes?' } })
  fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
  await waitFor(() => expect(screen.getByText('Supporting phrases: 2')).toBeInTheDocument())
  expect(ask.mock.calls[0][1]).toBe('Who prepares notes?')
  expect(screen.getByRole('button', { name: 'Markdown' })).toBeEnabled()
})

it('prevents duplicate requests, cancels on unmount, and shows empty state', async () => {
  let resolve!: (value: MeetingReport) => void
  const summarize = vi.spyOn(api, 'summarizeMeeting').mockImplementation(() => new Promise((done) => { resolve = done }))
  const view = render(<MeetingIntelligence session={session} entries={entries} />)
  fireEvent.click(screen.getByRole('button', { name: 'Generate Summary' }))
  expect(screen.getByRole('button', { name: /Generating summary/ })).toBeDisabled()
  expect(summarize).toHaveBeenCalledOnce()
  const signal = summarize.mock.calls[0][2]
  view.unmount()
  expect(signal?.aborted).toBe(true)
  await act(async () => resolve(report))
  render(<MeetingIntelligence session={session} entries={[]} />)
  expect(screen.getByText(/No report generated/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Generate Summary' })).toBeDisabled()
})

it('shows provider errors without replacing an existing report', async () => {
  vi.spyOn(api, 'summarizeMeeting').mockResolvedValueOnce(report).mockRejectedValueOnce(new Error('AI service unavailable'))
  render(<MeetingIntelligence session={session} entries={entries} />)
  fireEvent.click(screen.getByRole('button', { name: 'Generate Summary' }))
  await waitFor(() => expect(screen.getByText('योजना')).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: 'Regenerate Summary' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('AI service unavailable'))
  expect(screen.getByText('योजना')).toBeInTheDocument()
})
