import { useEffect, useRef, useState } from 'react'
import { Download, RotateCcw } from 'lucide-react'
import { advancedLatencyStats, latencySummary, timingCsv, type PhraseTimingRecord } from '../lib/latency'
import { diagnosticReport, diagnosticReportText, type DiagnosticCounters } from '../lib/diagnosticReport'

function displayMs(value: number | null): string {
  if (value === null) return 'Unavailable'
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`
}

export function LatencyDiagnostics({
  records, connection, onReset, capture = 'Idle', inputLevel = 0,
  capturedPhrases = 0, phraseCount = 0, processing = false, processingErrors = 0,
  droppedPhrases = 0, droppedSamples = 0, bufferOverflows = 0, websocketDisconnects = 0,
  playbackFailures = 0, queueDepth = 0, playbackQueueDepth = 0, source = 'meeting',
  sampleRate = null, reconnectAttempts = 0, reconnectSuccesses = 0,
  microphoneMuted = false, feedbackSuppression = false, speechProvider = 'captions',
  meetingSummaryRequests = 0, meetingQuestionRequests = 0, lastSummaryMs = null,
  lastQuestionMs = null, firstInterimMs = null, sessionDurationMs = null,
  connectionDurationMs = null, recentErrors = [], expanded = false, audioBlocks = 0, pendingAudioBlocks = 0,
  speechStarted = 0, speechEnded = 0, sourceDisconnects = 0,
  onSnapshot,
}: {
  records: PhraseTimingRecord[]
  connection: string
  onReset: () => void
  capture?: string
  inputLevel?: number
  capturedPhrases?: number
  phraseCount?: number
  processing?: boolean
  processingErrors?: number
  droppedPhrases?: number
  droppedSamples?: number
  bufferOverflows?: number
  websocketDisconnects?: number
  playbackFailures?: number
  queueDepth?: number
  playbackQueueDepth?: number
  source?: DiagnosticCounters['source']
  sampleRate?: number | null
  reconnectAttempts?: number
  reconnectSuccesses?: number
  microphoneMuted?: boolean
  feedbackSuppression?: boolean
  speechProvider?: DiagnosticCounters['speechProvider']
  meetingSummaryRequests?: number
  meetingQuestionRequests?: number
  lastSummaryMs?: number | null
  lastQuestionMs?: number | null
  firstInterimMs?: number | null
  sessionDurationMs?: number | null
  connectionDurationMs?: number | null
  recentErrors?: DiagnosticCounters['recentErrors']
  expanded?: boolean
  audioBlocks?: number
  pendingAudioBlocks?: number
  speechStarted?: number
  speechEnded?: number
  sourceDisconnects?: number
  onSnapshot?: (report: ReturnType<typeof diagnosticReport>) => void
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const [preview, setPreview] = useState(false)
  useEffect(() => { if (expanded && detailsRef.current) detailsRef.current.open = true }, [expanded])
  const downloadTimings = () => {
    if (!records.length) return
    const url = URL.createObjectURL(new Blob([timingCsv(records)], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'talkbuddy-phrase-timings.csv'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }
  const summary = latencySummary(records)
  const captionStats = advancedLatencyStats(records, 'captionMs')
  const playbackStats = advancedLatencyStats(records, 'totalMs')
  const stageStats = [
    ['VAD finalization to send', 'speechEndToSubmitMs'],
    ['Audio queue wait', 'audioQueueWaitMs'],
    ['WebSocket round trip', 'roundTripMs'],
    ['Speech recognition (STT)', 'sttMs'],
    ['Translation', 'translationMs'],
    ['Playback queue wait', 'queueWaitMs'],
  ] as const
  const report = diagnosticReport(records, {
    source, capture, connection, sampleRate, capturedPhrases, acceptedPhrases: phraseCount,
    droppedPhrases, droppedSamples, bufferOverflows, audioBlocks, pendingAudioBlocks,
    speechStarted, speechEnded, sourceDisconnects, websocketDisconnects,
    reconnectAttempts, reconnectSuccesses, processingErrors, playbackFailures,
    queueDepth, playbackQueueDepth, microphoneMuted, feedbackSuppression,
    speechProvider, meetingSummaryRequests, meetingQuestionRequests, lastSummaryMs, lastQuestionMs,
    firstInterimMs, sessionDurationMs, connectionDurationMs, recentErrors,
  })
  useEffect(() => { onSnapshot?.(report) })
  const downloadReport = (format: 'json' | 'txt') => {
    if (!preview) return
    const body = format === 'json' ? JSON.stringify(report, null, 2) + '\n' : diagnosticReportText(report)
    const url = URL.createObjectURL(new Blob([body], { type: format === 'json' ? 'application/json' : 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `talkbuddy-diagnostics.${format}`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }
  const latest = records.at(-1)
  const metrics = [
    ['Captured phrase duration', latest?.captureDurationMs ?? null, 'Browser'],
    ['Phrase encoding', latest?.encodingMs ?? null, 'Browser'],
    ['Speech end to submission', latest?.speechEndToSubmitMs ?? null, 'Browser estimate'],
    ['Audio queue wait', latest?.audioQueueWaitMs ?? null, 'Browser'],
    ['Speech end to caption', latest?.captionMs ?? null, 'Browser estimate'],
    ['WebSocket round trip', latest?.roundTripMs ?? null, 'Browser'],
    ['STT call duration', latest?.sttMs ?? null, 'Server'],
    ['Translation call duration', latest?.translationMs ?? null, 'Server'],
    ['Total server processing', latest?.serverProcessingMs ?? null, 'Server'],
    ['Azure speech preparation', latest?.ttsMs ?? null, 'Server'],
    ['Browser speech preparation', latest?.browserPreparationMs ?? null, 'Browser'],
    ['Playback queue wait', latest?.queueWaitMs ?? null, 'Browser'],
    ['Playback start delay', latest?.playbackStartDelayMs ?? null, 'Browser'],
  ] as const
  return <details ref={detailsRef} id="diagnostics" className="panel min-w-0 overflow-hidden">
    <summary className="cursor-pointer px-4 py-3 text-sm font-medium marker:text-muted sm:px-5">
      Diagnostics <span className="ml-2 text-xs font-normal text-muted">Last speech end to playback: {displayMs(summary.lastMs)}</span>
    </summary>
    <div className="border-t border-line px-4 pb-4 pt-3 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>Connection: {connection} · {records.length} recent phrase{records.length === 1 ? '' : 's'} · {summary.completeCount} with playback timing</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={downloadTimings} disabled={!records.length}><Download size={14} aria-hidden="true" />Download timings</button>
          <button type="button" className="btn-secondary" onClick={() => setPreview((value) => !value)} aria-expanded={preview}>Preview diagnostic report</button>
          <button type="button" className="btn-secondary" onClick={onReset} disabled={!records.length && !capturedPhrases && !phraseCount && !processingErrors && !droppedPhrases && !droppedSamples && !bufferOverflows && !websocketDisconnects && !playbackFailures}><RotateCcw size={14} aria-hidden="true" />Reset</button>
        </div>
      </div>
      <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Capture', capture], ['Audio source', source === 'meeting' ? 'Browser tab' : 'Microphone'],
          ['Input sample rate', sampleRate === null ? 'Unavailable' : `${sampleRate} Hz`],
          ['Processing', processing ? 'Yes' : 'No'],
          ['Relative input activity', `${Math.round(inputLevel * 100)}%`], ['Captured phrases', capturedPhrases], ['Phrases accepted', phraseCount],
          ['WebSocket queue', `${queueDepth}/4`], ['Playback queue', `${playbackQueueDepth}/8`],
          ['Processing errors', processingErrors], ['Dropped phrases', droppedPhrases],
          ['Dropped audio samples', droppedSamples], ['Buffer overflows', bufferOverflows],
          ['Audio blocks', audioBlocks], ['Audio worklet buffer', `${pendingAudioBlocks}/8`],
          ['Speech starts', speechStarted], ['Speech ends', speechEnded], ['Source disconnects', sourceDisconnects],
          ['WebSocket disconnects', websocketDisconnects], ['Playback failures', playbackFailures],
          ['Reconnect attempts', reconnectAttempts], ['Reconnect successes', reconnectSuccesses],
          ['Microphone mute', microphoneMuted ? 'On' : 'Off'], ['Feedback suppression', feedbackSuppression ? 'On' : 'Off'],
          ['Speech provider', speechProvider], ['Summary requests', meetingSummaryRequests], ['Meeting questions', meetingQuestionRequests],
          ['Last summary', displayMs(lastSummaryMs)], ['Last meeting answer', displayMs(lastQuestionMs)],
          ['First interim caption', displayMs(firstInterimMs)], ['Session duration', displayMs(sessionDurationMs)],
          ['Connection duration', displayMs(connectionDurationMs)], ['Recent error categories', recentErrors.length ? recentErrors.join(', ') : 'None observed'],
        ].map(([label, value]) => <div key={label} className="rounded-lg bg-raised p-2"><dt className="text-muted">{label}</dt><dd className="mt-0.5 font-medium text-foreground">{value}</dd></div>)}
      </dl>
      {!latest ? <p className="mt-3 text-sm text-muted">No phrase timings yet. Start interpreting to collect measurements in memory.</p> : <>
        <p className="mt-4 text-xs leading-5 text-muted">Median (p50) is the middle measured phrase; p95 is the slower end of this recent sample. Unavailable means the stage was not measured. These values cover at most 30 completed phrases, not provider guarantees.</p>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[420px] text-left text-xs"><caption className="mb-2 text-left font-semibold text-foreground">Recent stage latency</caption><thead><tr className="border-b border-line text-muted"><th scope="col" className="py-2">Stage</th><th scope="col" className="py-2">Samples</th><th scope="col" className="py-2">Median</th><th scope="col" className="py-2">p95</th></tr></thead><tbody>{stageStats.map(([label, field]) => { const stats = advancedLatencyStats(records, field); return <tr key={field} className="border-b border-line/60"><th scope="row" className="py-2 font-medium text-foreground">{label}</th><td>{stats.count}</td><td>{displayMs(stats.p50Ms)}</td><td>{displayMs(stats.p95Ms)}</td></tr> })}</tbody></table></div>
        <p className="mt-3 break-all text-xs text-muted">Last phrase: {latest.phraseId ?? 'Unavailable'} · Socket chunk: {latest.serverChunkId} · Capture started: {latest.captureStartedAtMs === null ? 'Unavailable' : 'Measured locally'} · Speech onset: {latest.speechStartAtMs === null ? 'Unavailable' : 'Estimated locally'}</p>
        <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Caption average', summary.captionAverageMs],
            ['Caption p50', summary.captionP50Ms],
            ['Caption p95', summary.captionP95Ms],
            ['Caption p99', captionStats.p99Ms],
            ['Caption minimum', captionStats.minMs],
            ['Caption maximum', captionStats.maxMs],
            ['Playback average', summary.averageMs],
            ['Playback p50', summary.p50Ms],
            ['Playback p95', summary.p95Ms],
            ['Playback p99', playbackStats.p99Ms],
            ['Playback minimum', playbackStats.minMs],
            ['Playback maximum', playbackStats.maxMs],
          ].map(([label, value]) => <div key={label} className="rounded-lg bg-raised p-3"><dt className="text-muted">{label}</dt><dd className="mt-1 text-sm font-semibold text-foreground">{displayMs(value as number | null)}</dd></div>)}
        </dl>
        <div className="mt-4" aria-label="Recent caption latency chart"><p className="text-xs font-medium text-muted">Recent caption latency (browser, measured)</p><div className="mt-2 flex h-12 items-end gap-0.5" aria-hidden="true">{records.map((record) => <div key={record.id} className="min-w-0 flex-1 rounded-t bg-accent/70" style={{ height: record.captionMs === null ? '2px' : `${Math.max(4, Math.min(100, record.captionMs / Math.max(1, captionStats.maxMs ?? 1) * 100))}%` }} />)}</div></div>
        <dl className="mt-4 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
          {metrics.map(([label, value, origin]) => <div key={label} className="flex min-w-0 justify-between gap-3 border-b border-line py-1.5"><dt className="min-w-0 text-muted">{label} <span className="sr-only">({origin})</span></dt><dd className="shrink-0 font-medium text-foreground">{displayMs(value)}</dd></div>)}
        </dl>
        <p className="mt-3 text-xs leading-5 text-muted">Browser and server durations use separate monotonic clocks. Speech onset/end are estimated from the detected pause. Playback start requires a browser speech start event; missing voice or events leave it unavailable. Statistics include only measured phrases. Dropped audio samples indicate main-thread overload; an affected phrase is discarded.</p>
      </>}
      {preview && <div className="mt-4 rounded-lg border border-line bg-raised p-3"><p className="text-xs font-medium">Privacy-safe report preview</p><p className="mt-1 text-xs text-muted">Generated locally. Contains numeric session metrics and browser capability flags only. No speech, account, device ID, or credentials.</p><pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify(report, null, 2)}</pre><div className="mt-2 flex flex-wrap gap-2"><button type="button" className="btn-secondary" onClick={() => downloadReport('json')}>Download JSON</button><button type="button" className="btn-secondary" onClick={() => downloadReport('txt')}>Download TXT</button></div></div>}
    </div>
  </details>
}
