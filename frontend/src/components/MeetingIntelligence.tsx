import { useEffect, useRef, useState } from 'react'
import { Button, Card, ErrorMessage } from './ui/Primitives'
import { LanguageSelect } from './LanguageSelect'
import { CustomSelect } from './ui/CustomSelect'
import { FileText, ListChecks, MessageCircle, Mic, Send, Square, Sparkles } from 'lucide-react'
import { startVoiceQuestion, MAX_QUESTION_SECONDS, type VoiceQuestionCapture } from '../lib/voiceQuestion'
import { api } from '../lib/api'
import { meetingReportPrintHtml, meetingReportText, meetingSnapshot, type MeetingAnswer, type MeetingReport, type ReferencedPoint } from '../lib/meetingIntelligence'
import type { TranscriptEntry, TranscriptSelection, TranscriptSession } from '../lib/transcriptExport'
import type { Language } from '../lib/types'

interface Props { session: TranscriptSession | null; entries: TranscriptEntry[]; truncated?: number; captureActive?: boolean; onDiagnostic?: (kind: 'summary' | 'ask', durationMs: number, success: boolean) => void; onReportPresence?: (present: boolean) => void }

function EvidenceList({ title, items }: { title: string; items: ReferencedPoint[] }) {
  return <section className="min-w-0"><h4 className="text-sm font-semibold">{title}</h4>{items.length ? <ul className="mt-2 space-y-2">{items.map((item, index) =>
    <li key={`${index}-${item.references.join('-')}`} className="break-words text-sm leading-6">{item.text} <span className="text-xs text-muted">Phrases {item.references.join(', ')}</span></li>)}</ul> : <p className="mt-1 text-sm text-muted">Not specified in the transcript.</p>}</section>
}

function downloadReport(report: MeetingReport, format: 'txt' | 'md'): void {
  const date = report.generated_at.slice(0, 10)
  const url = URL.createObjectURL(new Blob(['\uFEFF', meetingReportText(report, format)], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `talkbuddy-meeting-report-${date}.${format}`
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function printReport(report: MeetingReport): boolean {
  const popup = window.open('', '_blank')
  if (!popup) return false
  popup.opener = null
  popup.document.open()
  popup.document.write(meetingReportPrintHtml(report))
  popup.document.close()
  void popup.document.fonts?.ready.then(() => { if (!popup.closed) { popup.focus(); popup.print() } })
  if (!popup.document.fonts) { popup.focus(); popup.print() }
  return true
}

export function MeetingIntelligence({ session, entries, truncated = 0, captureActive = false, onDiagnostic, onReportPresence }: Props) {
  const [selection, setSelection] = useState<TranscriptSelection>('original')
  const [language, setLanguage] = useState<Language>((session?.targetLanguage || 'hi') as Language)
  const [report, setReport] = useState<MeetingReport | null>(null)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<MeetingAnswer | null>(null)
  const [busy, setBusy] = useState<'summary' | 'ask' | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState<'summary' | 'actions' | 'ask'>('summary')
  const [voiceState, setVoiceState] = useState<'idle' | 'requesting' | 'recording' | 'transcribing'>('idle')
  const [voiceSeconds, setVoiceSeconds] = useState(0)
  const voiceRef = useRef<VoiceQuestionCapture | null>(null)
  const voiceGeneration = useRef(0)
  const voiceStarting = useRef(false)
  const voiceTimer = useRef<number | null>(null)
  const transcribeController = useRef<AbortController | null>(null)
  const activeRef = useRef(false)
  const controllerRef = useRef<AbortController | null>(null)
  const sequenceRef = useRef(0)

  const clearVoiceTimer = () => { if (voiceTimer.current !== null) { window.clearInterval(voiceTimer.current); voiceTimer.current = null } }
  const cancelVoice = () => {
    voiceGeneration.current++
    clearVoiceTimer()
    transcribeController.current?.abort()
    transcribeController.current = null
    const capture = voiceRef.current
    voiceRef.current = null
    if (capture) void capture.cancel()
    setVoiceState('idle')
    setVoiceSeconds(0)
  }
  useEffect(() => () => { sequenceRef.current++; controllerRef.current?.abort(); voiceGeneration.current++; clearVoiceTimer(); transcribeController.current?.abort(); if (voiceRef.current) void voiceRef.current.cancel() }, [])
  useEffect(() => { if (captureActive && voiceState !== 'idle') cancelVoice() }, [captureActive, voiceState])
  useEffect(() => { onReportPresence?.(Boolean(report || answer)) }, [report, answer, onReportPresence])
  useEffect(() => {
    if (entries.length) return
    sequenceRef.current++
    controllerRef.current?.abort()
    activeRef.current = false
    setBusy(null)
    setReport(null)
    setAnswer(null)
    onReportPresence?.(false)
  }, [entries.length])

  const run = async (kind: 'summary' | 'ask') => {
    if (activeRef.current || !session || !entries.length) return
    if (kind === 'ask' && !question.trim()) { setError('Enter a question about this transcript.'); return }
    const snapshot = meetingSnapshot(session, entries, selection, truncated)
    if (!snapshot.phrases.length) { setError('No finalized captions are available.'); return }
    activeRef.current = true
    const sequence = ++sequenceRef.current
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(kind); setError(''); setNotice('')
    const began = performance.now()
    let success = false
    try {
      if (kind === 'summary') {
        const next = await api.summarizeMeeting(snapshot, language, controller.signal)
        if (sequence === sequenceRef.current) { onReportPresence?.(true); setReport(next); setAnswer(null); success = true }
      } else {
        const next = await api.askMeeting(snapshot, question.trim(), language, controller.signal)
        if (sequence === sequenceRef.current) { onReportPresence?.(true); setAnswer(next); success = true }
      }
    } catch (cause) {
      if (sequence === sequenceRef.current && !(cause instanceof DOMException && cause.name === 'AbortError')) {
        setError(cause instanceof Error ? cause.message : 'Meeting intelligence is unavailable. Try again later.')
      }
    } finally {
      if (sequence === sequenceRef.current) onDiagnostic?.(kind, Math.max(0, performance.now() - began), success)
      if (sequence === sequenceRef.current) { activeRef.current = false; controllerRef.current = null; setBusy(null) }
    }
  }

  const stopVoice = async () => {
    const capture = voiceRef.current
    if (!capture) return
    voiceRef.current = null
    clearVoiceTimer()
    const generation = voiceGeneration.current
    setVoiceState('transcribing')
    const controller = new AbortController()
    transcribeController.current = controller
    try {
      const wav = await capture.stop()
      if (generation !== voiceGeneration.current) return
      const result = await api.transcribeQuestion(wav, controller.signal)
      if (generation !== voiceGeneration.current) return
      if (!result.text.trim()) throw new Error('No speech was recognized. Please try again.')
      setQuestion(result.text.trim())
      setNotice('Question transcribed. Review or edit it, then press Ask.')
      setError('')
    } catch (cause) {
      if (generation === voiceGeneration.current && !(cause instanceof DOMException && cause.name === 'AbortError'))
        setError(cause instanceof Error ? cause.message : 'Could not transcribe the question. Please try again.')
    } finally {
      if (generation === voiceGeneration.current) { transcribeController.current = null; setVoiceState('idle'); setVoiceSeconds(0) }
    }
  }
  const startVoice = async () => {
    if (captureActive || voiceState !== 'idle' || voiceStarting.current) return
    voiceStarting.current = true
    const generation = ++voiceGeneration.current
    setError(''); setNotice(''); setVoiceState('requesting')
    try {
      const capture = await startVoiceQuestion()
      if (generation !== voiceGeneration.current || captureActive) { await capture.cancel(); return }
      voiceRef.current = capture
      setVoiceSeconds(0)
      setVoiceState('recording')
      const started = performance.now()
      voiceTimer.current = window.setInterval(() => {
        const elapsed = Math.floor((performance.now() - started) / 1000)
        setVoiceSeconds(Math.min(elapsed, MAX_QUESTION_SECONDS))
        if (elapsed >= MAX_QUESTION_SECONDS) void stopVoice()
      }, 250)
    } catch (cause) {
      if (generation === voiceGeneration.current) {
        setVoiceState('idle')
        setError(cause instanceof Error ? cause.message : 'Microphone is unavailable. Check browser permission and retry.')
      }
    } finally { voiceStarting.current = false }
  }

  return <Card id="intelligence" className="min-w-0 space-y-5 p-4 sm:p-6" aria-label="Meeting intelligence">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0"><p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent"><Sparkles size={14} aria-hidden="true" /> AI workspace</p><h2 className="text-xl font-semibold">Explore this transcript</h2><p className="mt-1 max-w-2xl text-sm leading-6 text-muted">Explore finalized captions with a grounded report or ask a question. Requests send transcript text to the configured Groq provider only when you choose. Reports and questions stay in this page and are not saved to history.</p></div>
      <span className="rounded-full border border-line bg-raised px-3 py-1.5 text-xs text-muted">{entries.length} finalized {entries.length === 1 ? 'phrase' : 'phrases'}</span>
    </div>
    <div className="grid gap-3 rounded-xl bg-raised p-3 sm:grid-cols-2" aria-label="Report configuration"><LanguageSelect id="summary-language" label="Summary language" value={language} onChange={(value) => setLanguage(value as Language)} /><CustomSelect id="summary-content" label="Transcript content for summary" value={selection} onChange={(value) => setSelection(value as TranscriptSelection)} options={[{ value: 'original', label: 'Original' }, { value: 'translated', label: 'Translated' }, { value: 'bilingual', label: 'Bilingual' }]} /></div>
    {truncated > 0 && <p role="status" className="rounded-lg border border-[var(--color-warning)] px-3 py-2 text-sm text-[var(--color-warning)]">{truncated} phrases are not in this snapshot. Any report will mark coverage incomplete.</p>}
    <div role="tablist" aria-label="Meeting intelligence views" className="flex gap-1 overflow-x-auto border-b border-line">
      {([{ key: 'summary', label: 'Summary', icon: FileText }, { key: 'actions', label: 'Action Items', icon: ListChecks }, { key: 'ask', label: 'Ask AI', icon: MessageCircle }] as const).map(({ key, label, icon: Icon }) =>
        <button key={key} id={`intelligence-tab-${key}`} type="button" role="tab" tabIndex={tab === key ? 0 : -1} aria-selected={tab === key} aria-controls={`intelligence-panel-${key}`} onClick={() => { if (key !== 'ask' && voiceState !== 'idle') cancelVoice(); setTab(key) }} onKeyDown={(event) => { const keys = ['summary', 'actions', 'ask'] as const; const current = keys.indexOf(key); const next = event.key === 'ArrowRight' ? (current + 1) % 3 : event.key === 'ArrowLeft' ? (current + 2) % 3 : event.key === 'Home' ? 0 : event.key === 'End' ? 2 : -1; if (next >= 0) { event.preventDefault(); if (keys[next] !== 'ask' && voiceState !== 'idle') cancelVoice(); setTab(keys[next]); document.getElementById(`intelligence-tab-${keys[next]}`)?.focus() } }} className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${tab === key ? 'border-accent text-foreground' : 'border-transparent text-muted hover:text-foreground'}`}><Icon size={16} aria-hidden="true" />{label}</button>)}
    </div>
    <div id={`intelligence-panel-${tab}`} role="tabpanel" aria-labelledby={`intelligence-tab-${tab}`} className="min-w-0 space-y-5">
      {tab === 'summary' && <>
        <div className="flex flex-wrap items-center gap-3"><Button type="button" variant="primary" disabled={!entries.length || Boolean(busy)} onClick={() => void run('summary')} busy={busy === 'summary'}>{busy === 'summary' ? 'Generating summary…' : report ? 'Regenerate Summary' : 'Generate Summary'}</Button><span className="text-xs text-muted">AI-generated, potentially inaccurate · not saved to history</span></div>
        {busy === 'summary' && <div role="status" className="rounded-xl bg-raised p-5 text-sm text-muted">Analyzing finalized phrases and checking evidence references…</div>}
        {!report && !busy && <div className="rounded-xl bg-raised p-6 text-center text-sm text-muted"><FileText size={24} className="mx-auto mb-3 text-accent" aria-hidden="true" />No report generated. Captions remain available without sending a summary request.</div>}
        {report && <div className="space-y-4" lang={report.summary_language}>
          <div className="rounded-xl bg-raised p-4 sm:p-5"><h3 className="break-words text-lg font-semibold">{report.meeting_title}</h3><p className="mt-1 text-xs text-muted">Generated {new Date(report.generated_at).toLocaleString()}</p><p className="mt-3 text-sm text-muted">Transcript coverage: <strong className="text-foreground">{report.coverage.covered_phrases}/{report.coverage.total_phrases} phrases</strong>{report.coverage.complete ? ' · Complete' : ` · Incomplete: ${report.coverage.omitted_phrases} omitted`}</p><div role="progressbar" aria-label="Transcript phrase coverage" aria-valuemin={0} aria-valuemax={report.coverage.total_phrases} aria-valuenow={report.coverage.covered_phrases} className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface"><div className="h-full rounded-full bg-accent" style={{ width: `${report.coverage.total_phrases ? Math.min(100, 100 * report.coverage.covered_phrases / report.coverage.total_phrases) : 0}%` }} /></div>{!report.coverage.complete && <p role="status" className="mt-2 text-sm text-[var(--color-warning)]">Review omitted phrases manually.</p>}</div>
          <section className="rounded-xl border border-line p-4 sm:p-5"><h4 className="text-sm font-semibold">Executive summary</h4><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7">{report.executive_summary}</p><p className="mt-3 text-xs text-muted">Evidence · Phrases {report.executive_summary_references.join(', ') || 'not specified'}</p></section>
          <div className="grid gap-3 md:grid-cols-2"><div className="rounded-xl border border-line p-4"><EvidenceList title="Key discussion points" items={report.key_points} /></div><div className="rounded-xl border border-line p-4"><EvidenceList title="Decisions" items={report.decisions} /></div><div className="rounded-xl border border-line p-4"><EvidenceList title="Unresolved questions" items={report.unresolved_questions} /></div><div className="rounded-xl border border-line p-4"><EvidenceList title="AI-generated follow-up recommendations" items={report.recommendations} /></div></div>
        </div>}
      </>}
      {tab === 'actions' && (report ? <div className="space-y-3" lang={report.summary_language}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-semibold">Action items</h3><span className="text-xs text-muted">{report.action_items.length} identified</span></div>{report.action_items.length ? report.action_items.map((item, index) => <article key={index} className="min-w-0 rounded-xl border border-line bg-raised p-4"><p className="break-words text-sm font-medium">{item.task}</p><div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted"><span>Owner: {item.owner || 'Not specified'}</span><span>Deadline: {item.deadline || 'Not specified'}</span><span>{item.classification}</span><span>Evidence · Phrases {item.references.join(', ')}</span></div></article>) : <p className="rounded-xl bg-raised p-5 text-sm text-muted">No action items identified in this transcript.</p>}</div> : <div className="rounded-xl bg-raised p-6 text-center text-sm text-muted">Generate a summary to view action items and their evidence.</div>)}
      {tab === 'ask' && <div className="space-y-4">
        <div><h3 className="text-base font-semibold">Ask about this meeting</h3><p className="mt-1 text-sm text-muted">Answers cite transcript phrases when available. The AI cannot answer beyond the selected transcript.</p></div>
        <div className="flex flex-wrap gap-2" aria-label="Suggested meeting questions">{['What decisions were made?', 'What tasks were assigned?', 'Which deadlines were mentioned?'].map((suggestion) => <Button key={suggestion} type="button" size="sm" className="max-w-full whitespace-normal text-left" onClick={() => setQuestion(suggestion)} disabled={voiceState !== 'idle'}>{suggestion}</Button>)}</div>
        <form onSubmit={(event) => { event.preventDefault(); void run('ask') }} className="rounded-xl border border-line bg-raised p-3 focus-within:border-accent">
          <label htmlFor="meeting-question" className="sr-only">Ask about this meeting</label><textarea id="meeting-question" className="min-h-24 w-full resize-y bg-transparent px-2 py-1 text-sm text-foreground outline-none placeholder:text-muted" maxLength={500} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask a question about the transcript…" />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3"><div className="flex flex-wrap items-center gap-2">{voiceState === 'recording' ? <Button type="button" onClick={() => void stopVoice()}><Square size={14} aria-hidden="true" /> Stop recording</Button> : <Button type="button" disabled={!entries.length || captureActive || voiceState !== 'idle'} onClick={() => void startVoice()} aria-label="Record voice question"><Mic size={16} aria-hidden="true" /> Voice question</Button>}{voiceState !== 'idle' && <Button type="button" onClick={cancelVoice}>Cancel</Button>}</div><Button type="submit" variant="primary" disabled={!entries.length || !question.trim() || Boolean(busy) || voiceState !== 'idle'} busy={busy === 'ask'}><Send size={15} aria-hidden="true" />{busy === 'ask' ? 'Answering…' : 'Ask'}</Button></div>
        </form>
        {captureActive && <p role="status" className="text-xs text-muted">Stop interpretation before recording a voice question. The microphone cannot safely serve both tasks at once.</p>}
        {voiceState !== 'idle' && <p role="status" className="text-sm text-accent">{voiceState === 'requesting' ? 'Requesting microphone permission…' : voiceState === 'recording' ? `Recording question · ${voiceSeconds}/${MAX_QUESTION_SECONDS} seconds` : 'Transcribing question…'}</p>}
        {answer && <div role="status" className="rounded-xl border border-line p-4 text-sm"><p className="whitespace-pre-wrap break-words leading-7">{answer.answer}</p><p className="mt-3 text-xs text-muted">{answer.answerable ? `Supporting phrases: ${answer.references.join(', ')}` : 'Not established by this transcript.'}</p></div>}
      </div>}
    </div>
    {report && <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4"><span className="mr-1 text-xs font-medium text-muted">Export Report</span><Button type="button" size="sm" onClick={() => downloadReport(report, 'txt')}>TXT</Button><Button type="button" size="sm" onClick={() => downloadReport(report, 'md')}>Markdown</Button><Button type="button" size="sm" onClick={() => { if (!printReport(report)) setNotice('Allow pop-ups for TalkBuddy to print or save a PDF.') }}>Print / Save PDF</Button></div>}
    {notice && <p role="status" className="text-sm text-muted">{notice}</p>}{error && <ErrorMessage message={error} />}
  </Card>
}
