import { useEffect, useRef, useState } from 'react'
import { Button, Card, ErrorMessage } from './ui/Primitives'
import { LanguageSelect } from './LanguageSelect'
import { api } from '../lib/api'
import { meetingReportPrintHtml, meetingReportText, meetingSnapshot, type MeetingAnswer, type MeetingReport, type ReferencedPoint } from '../lib/meetingIntelligence'
import type { TranscriptEntry, TranscriptSelection, TranscriptSession } from '../lib/transcriptExport'
import type { Language } from '../lib/types'

interface Props { session: TranscriptSession | null; entries: TranscriptEntry[]; truncated?: number; onDiagnostic?: (kind: 'summary' | 'ask', durationMs: number, success: boolean) => void; onReportPresence?: (present: boolean) => void }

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

export function MeetingIntelligence({ session, entries, truncated = 0, onDiagnostic, onReportPresence }: Props) {
  const [selection, setSelection] = useState<TranscriptSelection>('original')
  const [language, setLanguage] = useState<Language>((session?.targetLanguage || 'hi') as Language)
  const [report, setReport] = useState<MeetingReport | null>(null)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<MeetingAnswer | null>(null)
  const [busy, setBusy] = useState<'summary' | 'ask' | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const activeRef = useRef(false)
  const controllerRef = useRef<AbortController | null>(null)
  const sequenceRef = useRef(0)

  useEffect(() => () => { sequenceRef.current++; controllerRef.current?.abort() }, [])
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

  return <Card id="intelligence" className="min-w-0 space-y-4 p-4 sm:p-5" aria-label="Meeting intelligence">
    <div><h2 className="text-base font-semibold">Meeting Intelligence</h2><p className="mt-1 text-xs leading-5 text-muted">AI-generated and potentially inaccurate. Generate only when you choose; finalized transcript text is sent to the configured Groq LLM. Reports and questions stay in this page and are not saved to history.</p></div>
    <div className="grid gap-3 sm:grid-cols-2"><LanguageSelect id="summary-language" label="Summary language" value={language} onChange={(value) => setLanguage(value as Language)} /><label className="block text-xs font-semibold uppercase tracking-[.12em] text-muted">Transcript content<select aria-label="Transcript content for summary" value={selection} onChange={(event) => setSelection(event.target.value as TranscriptSelection)} className="field mt-2 w-full font-medium"><option value="original">Original</option><option value="translated">Translated</option><option value="bilingual">Bilingual</option></select></label></div>
    <div className="flex flex-wrap gap-2"><Button type="button" variant="primary" disabled={!entries.length || Boolean(busy)} onClick={() => void run('summary')}>{busy === 'summary' ? 'Generating summary…' : report ? 'Regenerate Summary' : 'Generate Summary'}</Button><span className="self-center text-xs text-muted">{entries.length} finalized phrases in this session</span></div>
    {truncated > 0 && <p role="status" className="text-xs text-[var(--color-warning)]">{truncated} phrases are not in this snapshot. Any report will mark coverage incomplete.</p>}
    {!report && !busy && <p className="rounded-md bg-raised p-3 text-sm text-muted">No report generated. Captions remain available without sending a summary request.</p>}
    {report && <div className="space-y-4 border-t border-line pt-4" lang={report.summary_language}>
      <div><h3 className="break-words text-lg font-semibold">{report.meeting_title}</h3><p className="mt-1 text-xs text-muted">Generated {new Date(report.generated_at).toLocaleString()} · {report.coverage.covered_phrases}/{report.coverage.total_phrases} phrases covered{report.coverage.complete ? '' : ` · Incomplete: ${report.coverage.omitted_phrases} omitted`}</p></div>
      {!report.coverage.complete && <p role="status" className="text-sm text-[var(--color-warning)]">This report covers only part of the transcript. Review omitted phrases manually.</p>}
      <section><h4 className="text-sm font-semibold">Executive summary</h4><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6">{report.executive_summary}</p><p className="text-xs text-muted">Phrases {report.executive_summary_references.join(', ') || 'not specified'}</p></section>
      <div className="grid gap-4 md:grid-cols-2"><EvidenceList title="Key discussion points" items={report.key_points} /><EvidenceList title="Decisions" items={report.decisions} /><section><h4 className="text-sm font-semibold">Action items</h4>{report.action_items.length ? <ul className="mt-2 space-y-2">{report.action_items.map((item, index) => <li key={index} className="break-words text-sm leading-6">{item.task}<span className="block text-xs text-muted">Owner: {item.owner || 'Not specified'} · Deadline: {item.deadline || 'Not specified'} · {item.classification} · Phrases {item.references.join(', ')}</span></li>)}</ul> : <p className="mt-1 text-sm text-muted">No action items identified.</p>}</section><EvidenceList title="Unresolved questions" items={report.unresolved_questions} /></div>
      <EvidenceList title="AI-generated follow-up recommendations" items={report.recommendations} />
      <div className="flex flex-wrap items-center gap-2"><span className="text-xs font-medium">Export Report</span><Button type="button" onClick={() => downloadReport(report, 'txt')}>TXT</Button><Button type="button" onClick={() => downloadReport(report, 'md')}>Markdown</Button><Button type="button" onClick={() => { if (!printReport(report)) setNotice('Allow pop-ups for TalkBuddy to print or save a PDF.') }}>Print / Save PDF</Button></div>
    </div>}
    <form className="space-y-2 border-t border-line pt-4" onSubmit={(event) => { event.preventDefault(); void run('ask') }}><label htmlFor="meeting-question" className="block text-sm font-semibold">Ask about this meeting</label><div className="flex flex-col gap-2 sm:flex-row"><input id="meeting-question" className="input min-w-0 flex-1" maxLength={500} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="What decisions were made?" /><Button type="submit" disabled={!entries.length || Boolean(busy)}>{busy === 'ask' ? 'Answering…' : 'Ask'}</Button></div></form>
    {answer && <div role="status" className="rounded-md bg-raised p-3 text-sm"><p className="whitespace-pre-wrap break-words">{answer.answer}</p><p className="mt-1 text-xs text-muted">{answer.answerable ? `Supporting phrases: ${answer.references.join(', ')}` : 'Not established by this transcript.'}</p></div>}
    {notice && <p role="status" className="text-sm text-muted">{notice}</p>}
    {error && <ErrorMessage message={error} />}
  </Card>
}
