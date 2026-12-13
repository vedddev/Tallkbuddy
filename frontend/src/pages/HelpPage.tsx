import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeading } from '../components/PageHeading'
import { Button, Card, EmptyState, Input } from '../components/ui/Primitives'
import { CustomSelect } from '../components/ui/CustomSelect'
import { useOnboarding } from '../contexts/OnboardingContext'
import { useOptionalFeatureMemory } from '../contexts/FeatureMemoryContext'
import { betaFeedbackReport, type FeedbackCategory } from '../lib/betaFeedback'

const guides = [
  { category: 'Getting Started', title: 'Choose a workspace', body: 'Use Text Translator for typed text, Microphone for your speech, or Live Meeting for a browser tab you explicitly share. Translation starts only when you press the relevant control.', to: '/dashboard' },
  { category: 'Text Translation', title: 'Choose source and target languages', body: 'Select your target language in Text Translator. Source auto-detection is available for speech; typed text is translated without a source-language hint unless the API supports one.', to: '/translate' },
  { category: 'Microphone Interpretation', title: 'Grant microphone permission and select a device', body: 'Open Microphone, choose a device if visible, then press Start. Your browser may hide device names until permission is granted. If access is denied, enable the microphone for this site in browser settings and retry.', to: '/microphone' },
  { category: 'Microphone Interpretation', title: 'Reduce audio feedback', body: 'Headphones are recommended. Optional microphone suppression during translated playback can reduce echo, but speech during playback may be missed. Browser echo cancellation is not perfect.', to: '/microphone' },
  { category: 'Live Meeting Interpretation', title: 'Share a browser tab with audio', body: 'Open Live Meeting, choose Share browser tab with audio, select the tab in the browser prompt, and enable tab audio. A website cannot silently capture another tab. Translated audio plays locally; it is not broadcast into your call.', to: '/meeting' },
  { category: 'Live Meeting Interpretation', title: 'Choose browser or native capture', body: 'Browser Tab Mode uses Chrome or Edge tab sharing and its visible sharing indicator. Native Desktop Mode requires the separately installed, paired Windows helper and explicit capture consent. Windows system audio can include multiple applications; it is captions only until safe playback routing is verified.', to: '/meeting' },
  { category: 'Meeting Intelligence', title: 'Generate a summary or ask a question', body: 'Transfer finalized captions from an interpreter or select an opted-in saved session. Generate a summary or ask a question explicitly. Transcript text is sent to the configured AI provider. Reports and answers remain in page memory.', to: '/meeting-intelligence' },
  { category: 'Personal Glossary', title: 'Guide terminology', body: 'Add a source term and preferred translation. You can restrict it by language and case. Edits to a running interpretation session may require reconnecting. AI wording is not guaranteed.', to: '/glossary' },
  { category: 'Translation History', title: 'Control saved history', body: 'History is off by default. Enable it in Settings and opt in for a session. Turning saving off does not delete existing sessions; use History to delete them.', to: '/history' },
  { category: 'Transcript Export', title: 'Export finalized captions and reports', body: 'On Microphone or Live Meeting, export finalized captions as TXT, SRT, or PDF. Untimed phrases are omitted from SRT. Meeting reports support TXT, Markdown, and browser Print / Save PDF.', to: '/meeting' },
  { category: 'Privacy and Security', title: 'What is sent to AI providers?', body: 'Complete audio phrases are sent for transcription and translation. Summary and Q&A requests send finalized transcript text to the configured provider. Raw audio is not saved by the browser; history is opt-in.', to: '/settings' },
  { category: 'Troubleshooting', title: 'Understand diagnostics and WebSocket disconnects', body: 'Diagnostics shows measured browser-session timing and error categories, with unavailable values clearly marked. If the connection drops, check network access and your login; TalkBuddy does not replay ambiguous audio after reconnecting.', to: '/diagnostics' },
  { category: 'Troubleshooting', title: 'Provider errors or missing speech voice', body: 'Try a shorter phrase and check the connection. If the configured speech provider fails, a compatible browser voice may play; otherwise captions remain. A voice in another language is never substituted silently.', to: '/meeting' },
] as const

export function HelpPage() {
  const { start } = useOnboarding()
  const featureMemory = useOptionalFeatureMemory()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All topics')
  const [feedbackCategory, setFeedbackCategory] = useState<FeedbackCategory>('bug')
  const [feedbackText, setFeedbackText] = useState('')
  const [includeDiagnostics, setIncludeDiagnostics] = useState(false)
  const [feedbackPreview, setFeedbackPreview] = useState('')
  const [feedbackError, setFeedbackError] = useState('')
  const prepareFeedback = () => {
    try {
      const diagnostics = includeDiagnostics ? featureMemory?.latestDiagnostics() : null
      setFeedbackPreview(betaFeedbackReport({ category: feedbackCategory, description: feedbackText, ...(diagnostics ? { diagnostics } : {}) }))
      setFeedbackError('')
    } catch (error) { setFeedbackError(error instanceof Error ? error.message : 'Check the feedback form.') }
  }
  const downloadFeedback = () => {
    const url = URL.createObjectURL(new Blob([feedbackPreview], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url; link.download = 'talkbuddy-beta-feedback.json'; link.click()
    URL.revokeObjectURL(url)
  }
  const categories = useMemo(() => ['All topics', ...new Set(guides.map((guide) => guide.category))], [])
  const visible = guides.filter((guide) => (category === 'All topics' || guide.category === category) && `${guide.category} ${guide.title} ${guide.body}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
  return <div className="min-w-0 space-y-5"><PageHeading eyebrow="HELP CENTER" title="How can we help?" description="Practical guidance for the features available in this version of TalkBuddy." /><Button type="button" onClick={start}>Restart onboarding</Button>
    <Card className="p-5"><Input id="help-search" label="Search help" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search permissions, captions, history…" /><CustomSelect id="help-category" label="Category" className="mt-4 sm:hidden" value={category} onChange={setCategory} options={categories.map((item) => ({ value: item, label: item }))} /><div className="mt-4 hidden flex-wrap gap-2 sm:flex" aria-label="Help categories">{categories.map((item) => <button type="button" key={item} aria-pressed={category === item} onClick={() => setCategory(item)} className={category === item ? 'btn-primary' : 'btn-secondary'}>{item}</button>)}</div></Card>
    {visible.length ? <div className="grid min-w-0 gap-3 md:grid-cols-2">{visible.map((guide) => <Card key={guide.title} className="min-w-0 p-4"><details><summary className="cursor-pointer text-sm font-semibold marker:text-accent">{guide.title}</summary><p className="mt-3 break-words text-sm leading-6 text-muted">{guide.body}</p><Link to={guide.to} className="mt-3 inline-block text-xs font-medium text-accent underline">Open {guide.category}</Link></details><p className="mt-2 text-xs text-muted">{guide.category}</p></Card>)}</div> : <EmptyState title="No matching help topics" description="Try another search or choose All topics." />}
    <Card className="space-y-3 p-5"><h2 className="text-lg font-semibold">Private beta feedback</h2><p className="text-sm text-muted">Create a local report to review and share through your approved private channel. Nothing is uploaded. Do not include passwords, codes, email addresses, private speech or transcripts.</p>
      <label htmlFor="feedback-category" className="block text-sm font-medium">Category</label><select id="feedback-category" className="field w-full" value={feedbackCategory} onChange={(event) => { setFeedbackCategory(event.target.value as FeedbackCategory); setFeedbackPreview('') }}><option value="bug">Bug report</option><option value="accuracy">Translation accuracy</option><option value="performance">Performance</option><option value="suggestion">Feature suggestion</option></select>
      <label htmlFor="feedback-description" className="block text-sm font-medium">Safe description</label><textarea id="feedback-description" className="field min-h-28 w-full" maxLength={2000} value={feedbackText} onChange={(event) => { setFeedbackText(event.target.value); setFeedbackPreview('') }} placeholder="Describe the issue without private conversation content" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={includeDiagnostics} onChange={(event) => { setIncludeDiagnostics(event.target.checked); setFeedbackPreview('') }} /> Include latest sanitized session diagnostics, if available</label>
      {feedbackError && <p role="alert" className="text-sm text-red-400">{feedbackError}</p>}
      <Button type="button" onClick={prepareFeedback}>Preview feedback</Button>
      {feedbackPreview && <><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md bg-raised p-3 text-xs">{feedbackPreview}</pre><Button type="button" onClick={downloadFeedback}>Download reviewed report</Button></>}
    </Card>
  </div>
}
