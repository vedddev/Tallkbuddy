import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeading } from '../components/PageHeading'
import { Button, Card, EmptyState } from '../components/ui/Primitives'
import { useFeatureMemory } from '../contexts/FeatureMemoryContext'
import { diagnosticReportText } from '../lib/diagnosticReport'

function formatMs(value: number | null): string { return value === null ? 'Unavailable' : `${Math.round(value)} ms` }
function download(body: string, format: 'json' | 'txt') {
  const url = URL.createObjectURL(new Blob([body], { type: format === 'json' ? 'application/json' : 'text/plain;charset=utf-8' }))
  const link = document.createElement('a'); link.href = url; link.download = `talkbuddy-diagnostics.${format}`; link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function DiagnosticsPage() {
  const { latestDiagnostics, clearDiagnostics } = useFeatureMemory()
  const [snapshot, setSnapshot] = useState(() => latestDiagnostics())
  const [preview, setPreview] = useState(false)
  const cards = useMemo(() => snapshot ? [
    ['Caption p50', formatMs(snapshot.latency.caption.p50Ms)], ['Caption p95', formatMs(snapshot.latency.caption.p95Ms)],
    ['Playback p50', formatMs(snapshot.latency.playback.p50Ms)], ['Playback p95', formatMs(snapshot.latency.playback.p95Ms)],
    ['STT p50 · server', formatMs(snapshot.latency.stt.p50Ms)], ['LLM p50 · server', formatMs(snapshot.latency.translation.p50Ms)],
    ['TTS p50 · server', formatMs(snapshot.latency.tts.p50Ms)], ['WebSocket p50 · browser', formatMs(snapshot.latency.websocketRoundTrip.p50Ms)],
    ['Playback queue p50', formatMs(snapshot.latency.playbackQueue.p50Ms)],
    ['Captured phrases', snapshot.audio.capturedPhrases], ['Dropped phrases', snapshot.audio.droppedPhrases],
    ['Buffer overflows', snapshot.audio.bufferOverflows], ['WebSocket disconnects', snapshot.websocket.disconnects],
    ['Reconnect attempts', snapshot.websocket.reconnectAttempts], ['Reconnect successes', snapshot.websocket.reconnectSuccesses],
    ['Speech starts', snapshot.audio.speechStarted], ['Speech ends', snapshot.audio.speechEnded],
    ['Summary requests', snapshot.meetingIntelligence.summaryRequests], ['Meeting questions', snapshot.meetingIntelligence.questionRequests],
    ['Last summary', formatMs(snapshot.meetingIntelligence.lastSummaryMs)], ['Last Q&A', formatMs(snapshot.meetingIntelligence.lastQuestionMs)],
  ] as const : [], [snapshot])
  return <div className="min-w-0 space-y-5"><PageHeading eyebrow="DIAGNOSTICS" title="Session diagnostics" description="A privacy-safe snapshot of this browser's recent interpretation activity. It is not a live system-wide monitor." />
    {!snapshot ? <EmptyState title="No interpretation diagnostics yet" description="Interpret a phrase in Microphone or Live Meeting to collect session metrics. Opening this page does not start audio capture or a WebSocket." action={<div className="flex flex-wrap gap-2"><Link to="/microphone" className="btn-primary">Open Microphone</Link><Link to="/meeting" className="btn-secondary">Open Live Meeting</Link></div>} /> : <>
      <Card className="space-y-2 p-5"><h2 className="text-sm font-semibold">Last browser session snapshot</h2><p className="text-xs text-muted">Captured {new Date(snapshot.generatedAt).toLocaleString()}. The previous interpretation page has closed; connection state below is its last observed state, not a live connection.</p><p className="text-sm">Source: {snapshot.source === 'meeting' ? 'Browser tab' : 'Microphone'} · Capture: {snapshot.status.capture} · WebSocket: {snapshot.status.connection}</p><p className="text-xs text-muted">Provider usage is local session counts. Exact token usage and process-level backend metrics are unavailable here.</p></Card>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">{cards.map(([label, value]) => <Card key={label} className="min-w-0 p-4"><p className="text-xs text-muted">{label}</p><p className="mt-2 text-lg font-semibold">{value}</p></Card>)}</div>
      <Card className="space-y-3 p-5"><h2 className="text-sm font-semibold">Audio and provider details</h2><p className="text-sm">Input sample rate: {snapshot.sampleRate === null ? 'Unavailable' : `${snapshot.sampleRate} Hz`} · Audio blocks: {snapshot.audio.audioBlocks} · Buffer: {snapshot.audio.pendingAudioBlocks}/8 blocks · Dropped samples: {snapshot.audio.droppedSamples}</p><p className="text-sm">Playback provider: {snapshot.playback.provider} · Playback failures: {snapshot.playback.failures} · Processing errors: {snapshot.errors.processing} · Completed phrases: {snapshot.providerUsage.completedPhrases}</p><p className="text-sm">Recent error categories: {snapshot.errors.recentCategories.join(', ') || 'None observed'}</p></Card>
      <Card className="space-y-3 p-5"><h2 className="text-sm font-semibold">Privacy-safe report</h2><p className="text-xs text-muted">Generated locally. No audio, transcript, account details, device IDs, cookies, or credentials.</p><Button onClick={() => setPreview((value) => !value)} aria-expanded={preview}>{preview ? 'Hide preview' : 'Preview report'}</Button>{preview && <><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md bg-raised p-3 text-xs">{JSON.stringify(snapshot, null, 2)}</pre><div className="flex flex-wrap gap-2"><Button onClick={() => download(JSON.stringify(snapshot, null, 2) + '\n', 'json')}>Download JSON</Button><Button onClick={() => download(diagnosticReportText(snapshot), 'txt')}>Download TXT</Button></div></>}</Card>
      <Button onClick={() => { clearDiagnostics(); setSnapshot(null); setPreview(false) }}>Reset session metrics</Button>
    </>}
  </div>
}
