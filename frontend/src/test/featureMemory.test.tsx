import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { FeatureMemoryProvider, useFeatureMemory } from '../contexts/FeatureMemoryContext'
import { DiagnosticsPage } from '../pages/DiagnosticsPage'
import { diagnosticReport, type DiagnosticCounters } from '../lib/diagnosticReport'

const state = vi.hoisted(() => ({ user: { id: 'owner-a' } as { id: string } | null }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user, loading: false }) }))

function Harness() {
  const { transcript, transfer, clearTranscript } = useFeatureMemory()
  return <><output aria-label="transferred count">{transcript?.entries.length ?? 0}</output>
    <button onClick={() => transfer({ session: { id: 'session-a', startedAt: '2026-11-01', sourceLanguage: 'en', targetLanguage: 'hi' }, truncated: 0, entries: [
      { sessionId: 'session-a', order: 1, original: 'Final phrase', translated: 'अंतिम', sourceLanguage: 'en', targetLanguage: 'hi', startMs: 0, endMs: 900 },
      { sessionId: 'other-session', order: 2, original: 'Private other session', translated: 'Other', sourceLanguage: 'en', targetLanguage: 'hi', startMs: 0, endMs: 900 },
    ] })}>Transfer</button><button onClick={clearTranscript}>Clear</button>
    <span>{transcript?.entries[0]?.original ?? 'Empty'}</span>
  </>
}

it('keeps only finalized current-session transcript data in memory and clears it on reset or logout', async () => {
  state.user = { id: 'owner-a' }
  const view = render(<FeatureMemoryProvider><Harness /></FeatureMemoryProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Transfer' }))
  expect(screen.getByLabelText('transferred count')).toHaveTextContent('1')
  expect(screen.queryByText('Private other session')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
  expect(screen.getByText('Empty')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Transfer' }))
  state.user = null
  view.rerender(<FeatureMemoryProvider><Harness /></FeatureMemoryProvider>)
  await waitFor(() => expect(screen.getByLabelText('transferred count')).toHaveTextContent('0'))
})

const counters: DiagnosticCounters = {
  source: 'microphone', capture: 'Stopped', connection: 'Disconnected', sampleRate: 48000,
  capturedPhrases: 2, acceptedPhrases: 1, droppedPhrases: 1, droppedSamples: 4,
  bufferOverflows: 0, audioBlocks: 10, pendingAudioBlocks: 0, speechStarted: 2,
  speechEnded: 1, sourceDisconnects: 0, websocketDisconnects: 1,
  reconnectAttempts: 1, reconnectSuccesses: 0, processingErrors: 0,
  playbackFailures: 0, queueDepth: 0, playbackQueueDepth: 0,
  microphoneMuted: false, feedbackSuppression: true, speechProvider: 'captions',
  meetingSummaryRequests: 0, meetingQuestionRequests: 0, lastSummaryMs: null,
  lastQuestionMs: null, firstInterimMs: null, sessionDurationMs: 1000,
  connectionDurationMs: 800, recentErrors: ['network'],
}
function DiagnosticHarness() {
  const { saveDiagnostics } = useFeatureMemory()
  const [show, setShow] = useState(false)
  return <><button onClick={() => { saveDiagnostics(diagnosticReport([], counters)); setShow(true) }}>Seed snapshot</button>{show && <DiagnosticsPage />}</>
}

it('shows only a local session snapshot, previews safe export, and clears it on reset', () => {
  state.user = { id: 'owner-a' }
  render(<FeatureMemoryProvider><MemoryRouter><DiagnosticHarness /></MemoryRouter></FeatureMemoryProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Seed snapshot' }))
  expect(screen.getByText('Dropped phrases').parentElement).toHaveTextContent('1')
  expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(0)
  expect(screen.queryByRole('button', { name: 'Download JSON' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Preview report' }))
  expect(screen.getByRole('button', { name: 'Download JSON' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Reset session metrics' }))
  expect(screen.getByText('No interpretation diagnostics yet')).toBeInTheDocument()
})
