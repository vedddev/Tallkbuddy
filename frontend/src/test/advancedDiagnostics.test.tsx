import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { LatencyDiagnostics } from '../components/LatencyDiagnostics'
import { diagnosticReport, diagnosticReportText, type DiagnosticCounters } from '../lib/diagnosticReport'
import { advancedLatencyStats, timingRecord } from '../lib/latency'
import { unpackAudioBlock } from '../lib/audio'

const result = { type: 'result' as const, chunk_id: 1, original: 'private transcript', translated: 'private translation',
  target_language: 'hi' as const, detected_language: 'en', processing_time_ms: 200 }
const counters: DiagnosticCounters = {
  source: 'microphone', capture: 'Listening', connection: 'Connected', sampleRate: 48000,
  capturedPhrases: 2, acceptedPhrases: 1, droppedPhrases: 1, droppedSamples: 10,
  bufferOverflows: 1, audioBlocks: 100, pendingAudioBlocks: 2, speechStarted: 2,
  speechEnded: 1, sourceDisconnects: 0, websocketDisconnects: 1,
  reconnectAttempts: 1, reconnectSuccesses: 1, processingErrors: 0,
  playbackFailures: 0, queueDepth: 0, playbackQueueDepth: 0,
  microphoneMuted: false, feedbackSuppression: true, speechProvider: 'captions',
  meetingSummaryRequests: 0, meetingQuestionRequests: 0, lastSummaryMs: null, lastQuestionMs: null,
  firstInterimMs: null, sessionDurationMs: null,
  connectionDurationMs: null, recentErrors: [],
}

it('computes bounded session p99, extrema, and honest missing values', () => {
  const base = timingRecord(1, result)
  const rows = [100, 200, 300].map((captionMs, index) => ({ ...base, id: index, captionMs }))
  expect(advancedLatencyStats(rows, 'captionMs')).toEqual({ count: 3, averageMs: 200, minMs: 100,
    maxMs: 300, p50Ms: 200, p95Ms: 290, p99Ms: 298 })
  expect(advancedLatencyStats([], 'totalMs').p99Ms).toBeNull()
  expect(advancedLatencyStats([base], 'totalMs').averageMs).toBeNull()
})

it('exports only whitelisted local diagnostic counters and no speech or identity', () => {
  const record = timingRecord(1, result, { capture: { phraseId: 'private-phrase', speechEndAtMs: 1, captureDurationMs: 100 }, submittedAtMs: 2, receivedAtMs: 3 })
  const report = diagnosticReport([record], counters, new Date('2026-01-01T00:00:00Z'))
  const exported = JSON.stringify(report) + diagnosticReportText(report)
  expect(report.source).toBe('microphone')
  expect(report.audio.pendingAudioBlocks).toBe(2)
  expect(report.latency.caption.count).toBe(1)
  expect(report.latency.stt.count).toBe(0)
  expect(report.latency.stt.p50Ms).toBeNull()
  expect(diagnosticReport([{ ...record, sttMs: 120, translationMs: 80, ttsMs: 90 }], counters).latency.stt.p50Ms).toBe(120)
  for (const privateValue of ['private transcript', 'private translation', 'private-phrase', 'email', 'cookie', 'deviceId']) {
    expect(exported).not.toContain(privateValue)
  }
})

it('previews diagnostics before allowing a local JSON or TXT download', () => {
  render(<LatencyDiagnostics records={[]} connection="Disconnected" onReset={vi.fn()} source="meeting" />)
  fireEvent.click(screen.getByText(/Diagnostics/))
  expect(screen.queryByRole('button', { name: 'Download JSON' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Preview diagnostic report' }))
  expect(screen.getByText('Privacy-safe report preview')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Download JSON' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Download TXT' })).toBeInTheDocument()
  expect(screen.getByText('Audio worklet buffer').nextElementSibling).toHaveTextContent('0/8')
})

it('shows measured stage medians and p95 with sample counts', () => {
  const base = timingRecord(1, result)
  render(<LatencyDiagnostics records={[
    { ...base, id: 1, captionMs: 100, sttMs: 50, speechEndToSubmitMs: 20 },
    { ...base, id: 2, captionMs: 300, sttMs: 150, speechEndToSubmitMs: 40 },
  ]} connection="Connected" onReset={vi.fn()} />)
  fireEvent.click(screen.getByText(/Diagnostics/))
  expect(screen.getByRole('table', { name: 'Recent stage latency' })).toBeInTheDocument()
  const sttRow = screen.getByRole('row', { name: /Speech recognition \(STT\)/ })
  expect(sttRow).toHaveTextContent('2')
  expect(sttRow).toHaveTextContent('100 ms')
  expect(sttRow).toHaveTextContent('145 ms')
})

it('accepts bounded AudioWorklet queue diagnostics and rejects malformed values', () => {
  const samples = new Float32Array([0.1])
  expect(unpackAudioBlock({ samples, droppedSamples: 0, pendingBlocks: 8 })?.pendingBlocks).toBe(8)
  expect(unpackAudioBlock({ samples, droppedSamples: 0, pendingBlocks: 9 })).toBeNull()
})
