import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { MeetingIntelligence } from '../components/MeetingIntelligence'
import { PageHeading } from '../components/PageHeading'
import { Button, Card, EmptyState, ErrorMessage, LoadingState } from '../components/ui/Primitives'
import { useFeatureMemory, type TemporaryTranscript } from '../contexts/FeatureMemoryContext'
import { useUnsavedReportSafety } from '../contexts/NavigationSafetyContext'
import { api } from '../lib/api'
import type { Page, SessionDetail, TranslationMessage, TranslationSession } from '../lib/types'

const PAGE_SIZE = 20
const SAVED_PAGE_SIZE = 100
const MAX_SAVED_MESSAGES = 300
const MAX_TRANSCRIPT_BYTES = 300_000

/** Saved messages have creation dates, but no precise speech boundaries. */
function fromSaved(detail: SessionDetail, selectedMessages: TranslationMessage[]): TemporaryTranscript {
  const { session, messages } = detail
  return {
    session: { id: session.id, startedAt: session.started_at, sourceLanguage: session.source_language, targetLanguage: session.target_language },
    entries: selectedMessages.map((message, index) => ({ sessionId: session.id, order: index + 1,
      original: message.original_text, translated: message.translated_text, sourceLanguage: message.detected_language,
      targetLanguage: session.target_language, startMs: null, endMs: null })),
    truncated: Math.max(0, messages.total - selectedMessages.length),
  }
}

/** Read a bounded, oldest-first transcript without silently losing later pages. */
export async function loadSavedTranscript(id: string, isCurrent: () => boolean = () => true): Promise<TemporaryTranscript | null> {
  const first = await api.session(id, 0, SAVED_PAGE_SIZE)
  if (first.messages.total > 100_000) throw new Error('This saved session is too large for the current report format. Review its history instead.')
  const selected: TranslationMessage[] = []
  const encoder = new TextEncoder()
  let bytes = 0
  let page = first
  while (isCurrent()) {
    for (const message of page.messages.items) {
      const size = encoder.encode(message.original_text + message.translated_text).byteLength
      if (selected.length >= MAX_SAVED_MESSAGES || bytes + size > MAX_TRANSCRIPT_BYTES) return fromSaved(first, selected)
      selected.push(message)
      bytes += size
    }
    if (!page.messages.items.length || selected.length >= first.messages.total || selected.length >= MAX_SAVED_MESSAGES) break
    page = await api.session(id, selected.length, Math.min(SAVED_PAGE_SIZE, MAX_SAVED_MESSAGES - selected.length))
  }
  return isCurrent() ? fromSaved(first, selected) : null
}

export function MeetingIntelligencePage() {
  const { transcript, clearTranscript } = useFeatureMemory()
  const markUnsavedReport = useUnsavedReportSafety()
  const [unsavedReport, setUnsavedReport] = useState(false)
  const [selected, setSelected] = useState<TemporaryTranscript | null>(null)
  const [sessions, setSessions] = useState<Page<TranslationSession> | null>(null)
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadingSession, setLoadingSession] = useState(false)
  const [error, setError] = useState('')
  const [historyEnabled, setHistoryEnabled] = useState(false)
  const [retry, setRetry] = useState(0)
  const requestSequence = useRef(0)
  useEffect(() => () => { requestSequence.current++; markUnsavedReport(false) }, [markUnsavedReport])
  const reportPresence = useCallback((present: boolean) => {
    setUnsavedReport(present)
    markUnsavedReport(present)
  }, [markUnsavedReport])
  const confirmReplace = () => !unsavedReport || window.confirm('Switching transcripts discards the report or answer in this page. Export the report first if needed. Continue?')

  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    void api.preferences().then(async (preferences) => {
      if (!active) return
      setHistoryEnabled(preferences.save_history_enabled)
      const page = await api.history(offset, PAGE_SIZE)
      if (active) setSessions(page)
    }).catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load saved sessions.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [offset, retry])

  const loadSaved = async (id: string) => {
    if (!confirmReplace()) return
    const sequence = ++requestSequence.current
    setLoadingSession(true); setError('')
    try { const next = await loadSavedTranscript(id, () => sequence === requestSequence.current); if (next && sequence === requestSequence.current) setSelected(next) }
    catch (cause) { if (sequence === requestSequence.current) setError(cause instanceof Error ? cause.message : 'Could not load this session.') }
    finally { if (sequence === requestSequence.current) setLoadingSession(false) }
  }
  const useTransferred = () => {
    if (!confirmReplace()) return
    requestSequence.current++
    setLoadingSession(false)
    setSelected(null)
    reportPresence(false)
  }
  const clearTemporary = () => {
    if (!selected && !confirmReplace()) return
    clearTranscript()
    if (!selected) reportPresence(false)
  }
  const current = selected ?? transcript
  return <div className="min-w-0 space-y-5">
    <PageHeading eyebrow="MEETING INTELLIGENCE" title="Understand the conversation" description="Choose finalized captions and explicitly request an AI-generated report or transcript-grounded answer. Transcript text is sent to the configured Groq provider." />
    <p className="rounded-lg bg-raised px-4 py-3 text-xs leading-5 text-muted">Each summary or Q&A request uses provider capacity and may consume quota. Long transcripts can require multiple provider calls; coverage is shown in the report. AI-generated claims should be checked against their phrase references.</p>
    <Card className="min-w-0 space-y-3 p-4 sm:p-5">
      <h2 className="text-sm font-semibold">Transcript source</h2>
      {transcript && <div className="flex flex-wrap items-center gap-2"><Button type="button" variant={selected ? 'secondary' : 'primary'} onClick={useTransferred}>Current transferred transcript · {transcript.entries.length} phrases</Button><Button type="button" onClick={clearTemporary}>Clear temporary transcript</Button></div>}
      {loading ? <LoadingState label="Checking saved sessions…" /> : <><label htmlFor="intelligence-saved" className="block text-xs font-medium text-muted">Previously saved session</label><select id="intelligence-saved" className="field w-full max-w-xl" value={selected?.session.id ?? ''} onChange={(event) => { if (event.target.value) void loadSaved(event.target.value); else useTransferred() }}><option value="">{transcript ? 'Use transferred transcript' : 'Choose a saved session'}</option>{sessions?.items.map((item) => <option key={item.id} value={item.id}>{item.title || 'Untitled session'} · {new Date(item.started_at).toLocaleString()}</option>)}</select><p className="text-xs text-muted">Saved sessions load oldest first, up to 300 messages and 300 KB of text. Remaining messages are explicitly counted as omitted; precise speech timing is unavailable in saved history. {historyEnabled ? '' : 'Future history saving is off; previously saved sessions remain accessible.'}</p>{sessions && sessions.total > PAGE_SIZE && <div className="flex items-center gap-2 text-xs text-muted"><Button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Previous</Button><span>{offset + 1}–{Math.min(offset + PAGE_SIZE, sessions.total)} of {sessions.total}</span><Button disabled={offset + PAGE_SIZE >= sessions.total} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</Button></div>}</>}
      {loadingSession && <LoadingState label="Loading finalized messages…" />}
      {error && <div className="space-y-2"><ErrorMessage message={error} /><Button onClick={() => setRetry((value) => value + 1)}>Retry</Button></div>}
    </Card>
    {current?.entries.length ? <MeetingIntelligence key={current.session.id} session={current.session} entries={current.entries} truncated={current.truncated} onReportPresence={reportPresence} /> : <EmptyState title="No finalized transcript selected" description="Start microphone or browser-tab interpretation, then explicitly transfer its finalized captions here. Nothing is summarized automatically." action={<div className="flex flex-wrap gap-2"><Link className="btn-primary" to="/microphone">Open Microphone</Link><Link className="btn-secondary" to="/meeting">Open Live Meeting</Link></div>} />}
  </div>
}
