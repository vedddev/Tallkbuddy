import type { Language } from './types'
import type { TranscriptEntry, TranscriptSelection, TranscriptSession } from './transcriptExport'

export interface MeetingPhrase {
  order: number
  original: string
  translated: string | null
  source_language: string | null
  target_language: string
  start_ms: number | null
  end_ms: number | null
  is_final: true
}

export interface MeetingSnapshot {
  session_id: string
  selection: TranscriptSelection
  omitted_before: number
  phrases: MeetingPhrase[]
}

export interface ReferencedPoint { text: string; references: number[] }
export interface ActionItem { task: string; owner: string | null; deadline: string | null; classification: 'explicit' | 'inferred'; references: number[] }
export interface TranscriptCoverage { total_phrases: number; covered_phrases: number; omitted_phrases: number; complete: boolean; selection: TranscriptSelection }
export interface MeetingReport {
  session_id: string
  summary_language: Language
  generated_at: string
  meeting_title: string
  executive_summary: string
  executive_summary_references: number[]
  key_points: ReferencedPoint[]
  decisions: ReferencedPoint[]
  action_items: ActionItem[]
  unresolved_questions: ReferencedPoint[]
  recommendations: ReferencedPoint[]
  coverage: TranscriptCoverage
  ai_generated: true
}
export interface MeetingAnswer { answer: string; references: number[]; answerable: boolean; coverage: TranscriptCoverage; ai_generated: true }

/** Copy only finalized, current-session phrases. Never send provisional captions. */
export function meetingSnapshot(session: TranscriptSession, entries: TranscriptEntry[], selection: TranscriptSelection, omittedBefore = 0): MeetingSnapshot {
  const phrases = entries.filter((item) => item.sessionId === session.id && item.original.trim())
    .sort((a, b) => a.order - b.order)
    .slice(0, 1000)
    .map((item): MeetingPhrase => ({ order: item.order, original: item.original, translated: item.translated,
      source_language: item.sourceLanguage, target_language: item.targetLanguage,
      start_ms: item.startMs, end_ms: item.endMs, is_final: true }))
  return { session_id: session.id, selection, omitted_before: omittedBefore, phrases }
}

function lines(report: MeetingReport): string[] {
  const points = (items: ReferencedPoint[]) => items.length ? items.map((item) => `- ${item.text} [phrases ${item.references.join(', ')}]`) : ['- Not specified']
  return [report.meeting_title, `Generated: ${report.generated_at}`, `Language: ${report.summary_language}`,
    `Coverage: ${report.coverage.covered_phrases}/${report.coverage.total_phrases} phrases${report.coverage.complete ? '' : ' (incomplete)'}`,
    'AI-generated; verify important details against the transcript.', '', 'Executive summary', report.executive_summary,
    `Evidence: ${report.executive_summary_references.join(', ') || 'Not specified'}`, '',
    'Key discussion points', ...points(report.key_points), '', 'Decisions', ...points(report.decisions), '',
    'Action items', ...(report.action_items.length ? report.action_items.map((item) =>
      `- ${item.task} | Owner: ${item.owner || 'Not specified'} | Deadline: ${item.deadline || 'Not specified'} | ${item.classification} | Phrases: ${item.references.join(', ')}`) : ['- Not specified']), '',
    'Unresolved questions', ...points(report.unresolved_questions), '',
    'AI-generated follow-up recommendations', ...points(report.recommendations)]
}

export function meetingReportText(report: MeetingReport, format: 'txt' | 'md'): string {
  const content = lines(report)
  if (format === 'txt') return content.join('\n') + '\n'
  const headings = new Set(['Executive summary', 'Key discussion points', 'Decisions', 'Action items', 'Unresolved questions', 'AI-generated follow-up recommendations'])
  return content.map((line, index) => index === 0 ? `# ${line}` : headings.has(line) ? `## ${line}` : line).join('\n') + '\n'
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}

/** Local print document; no network fonts or external assets. */
export function meetingReportPrintHtml(report: MeetingReport): string {
  const body = meetingReportText(report, 'txt').split('\n').map((line) => `<p>${escapeHtml(line)}</p>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>TalkBuddy meeting report</title><style>@page{size:A4;margin:18mm}body{font:11pt/1.5 Inter,"Noto Sans Devanagari","Nirmala UI",Mangal,sans-serif;color:#17171d}p{white-space:pre-wrap;overflow-wrap:anywhere;margin:2mm 0}p:first-child{font-size:18pt;font-weight:bold}</style></head><body>${body}</body></html>`
}
