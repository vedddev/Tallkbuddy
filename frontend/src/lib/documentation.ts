export interface DocumentationSection {
  id: string
  title: string
  paragraphs: string[]
  steps?: string[]
  command?: string
  note?: { kind: 'info' | 'warning'; text: string }
}

export interface DocumentationTopic {
  slug: string
  title: string
  description: string
  category: 'Start here' | 'Interpretation' | 'Workspace' | 'Reference'
  sections: DocumentationSection[]
}

export const documentationTopics: DocumentationTopic[] = [
  {
    slug: 'getting-started', title: 'Getting Started', category: 'Start here', description: 'Choose a workspace and make your first translation.',
    sections: [
      { id: 'choose-a-workspace', title: 'Choose a workspace', paragraphs: ['Create an account or sign in, then open Text Translator for typed text, Microphone for your speech, or Live Meeting for audio from a browser tab or the optional Windows helper. Nothing starts recording when you open a page.'], steps: ['Open Workspace from the navigation bar.', 'Choose a source and target language. Auto-detect is available for speech.', 'Press Start only after selecting the audio source you want to share.'] },
      { id: 'what-to-expect', title: 'What to expect', paragraphs: ['TalkBuddy sends completed speech phrases to the configured speech recognition and translation providers. It displays finalized original and translated captions. Local translated speech depends on a compatible browser voice or optional configured Azure speech.'], note: { kind: 'info', text: 'Audio capture and meeting summaries are separate actions. Opening a workspace does not start either one.' } },
      { id: 'privacy-defaults', title: 'Privacy defaults', paragraphs: ['Translation history is off by default. Saving a session requires both the account preference and session-level opt-in. Meeting reports stay in page memory unless you explicitly export them.'] },
    ],
  },
  {
    slug: 'native-helper', title: 'Native Helper', category: 'Interpretation', description: 'Pair the optional Windows companion with your account.',
    sections: [
      { id: 'availability', title: 'Availability', paragraphs: ['Native Desktop Mode uses the optional Windows companion to capture a selected microphone or Windows playback endpoint. A public installer is not available yet. The helper and website must connect to the same backend account. Browser Tab Mode remains available without the helper.'], note: { kind: 'warning', text: 'Native system audio may include other applications using the selected playback endpoint. It is not isolated to a single meeting or browser tab.' } },
      { id: 'connect-native-helper', title: 'Connect Native Helper', paragraphs: ['On Live Meeting, choose Native Desktop Mode and select Connect Native Helper. The website displays a short-lived, single-use code before opening the helper. Copy the code, open the helper, paste it into the pairing dialog, and select Connect. The website shows Connected only after the backend verifies the pairing.'], steps: ['Sign in to TalkBuddy in the browser.', 'Choose Native Desktop Mode on Live Meeting.', 'Select Connect Native Helper, copy the code, then select Open Native Helper.', 'Paste the code in the native dialog and select Connect.'], note: { kind: 'info', text: 'Never put passwords, cookies, or the pairing code into a custom protocol URL. If the code expires, generate a new one.' } },
      { id: 'local-development', title: 'Local development setup', paragraphs: ['If you are using a local source checkout on Windows, register the helper protocol once from the repository root. Keep that checkout in place; rerun registration if the launcher location changes.'], command: '.\\desktop_bridge\\.venv\\Scripts\\python.exe -m desktop_companion --register-protocol' },
    ],
  },
  {
    slug: 'live-meeting', title: 'Live Meeting', category: 'Interpretation', description: 'Follow spoken meeting audio with translated captions.',
    sections: [
      { id: 'select-a-mode', title: 'Select a capture mode', paragraphs: ['Live Meeting offers Native Desktop Mode when the optional Windows helper is paired, and Browser Tab Mode as a browser-only option. The two modes use different capture permissions and cannot run as duplicate interpretation sessions.'], steps: ['Open Live Meeting.', 'Choose Native Desktop Mode or Browser Tab Mode.', 'Select languages and an audio source, then explicitly start interpretation.'] },
      { id: 'meeting-apps', title: 'Meeting applications', paragraphs: ['Native system audio captures the selected Windows playback endpoint and can include audio from YouTube, Google Meet, Zoom, Teams, and other applications using that endpoint. It does not identify or isolate one application. Browser Tab Mode captures only the tab you explicitly share with audio enabled.'], note: { kind: 'warning', text: 'Translated speech is local. TalkBuddy does not automatically send it to meeting participants.' } },
      { id: 'session-controls', title: 'Session controls', paragraphs: ['Pause temporarily suspends capture. Resume continues the authorized session. Stop releases capture and the WebSocket connection. If a connection is interrupted, TalkBuddy makes bounded reconnect attempts without replaying ambiguous phrases.'] },
    ],
  },
  {
    slug: 'microphone-translation', title: 'Microphone Translation', category: 'Interpretation', description: 'Interpret speech from a microphone you choose.',
    sections: [
      { id: 'choose-a-device', title: 'Choose a microphone', paragraphs: ['Open Microphone, select an available input device, and press Start. Browsers may hide device labels before permission is granted. TalkBuddy requests access only after an explicit action and does not silently switch to another device.'], steps: ['Allow microphone access in your browser when prompted.', 'Speak a short, clear phrase and watch the measured input level.', 'Read finalized original and translated captions; use Pause, Resume, or Stop as needed.'] },
      { id: 'feedback', title: 'Avoid audio feedback', paragraphs: ['Headphones are recommended when translated speech plays near the microphone. Optional microphone suppression during playback reduces feedback but may miss speech spoken during playback. Browser echo cancellation cannot guarantee complete feedback prevention.'] },
      { id: 'permission-errors', title: 'Permission or device errors', paragraphs: ['If access is denied, allow this site to use the microphone in browser settings and try again. If a selected device disconnects, stop the session and choose an available input. TalkBuddy does not start a replacement stream automatically.'] },
    ],
  },
  {
    slug: 'browser-tab-mode', title: 'Browser Tab Mode', category: 'Interpretation', description: 'Share one browser tab with audio, with clear browser consent.',
    sections: [
      { id: 'share-tab-audio', title: 'Share tab audio', paragraphs: ['Choose Browser Tab Mode on Live Meeting and press Start. In the browser picker, select a tab containing spoken audio and enable tab audio sharing. The browser controls the sharing indicator and permission dialog.'], steps: ['Open a tab with non-sensitive spoken audio.', 'Start Browser Tab Mode and select that tab in the browser prompt.', 'Ensure Share tab audio is enabled, then watch the input level and captions.'], note: { kind: 'info', text: 'TalkBuddy cannot hide the browser sharing banner or capture a tab silently.' } },
      { id: 'when-sharing-ends', title: 'When sharing ends', paragraphs: ['Stop sharing from TalkBuddy or the browser. Closing the shared tab or revoking permission ends capture and releases its tracks. If no audio arrives, check that the selected tab is playing and tab audio was enabled.'] },
    ],
  },
  {
    slug: 'floating-widget', title: 'Floating Widget', category: 'Interpretation', description: 'Keep finalized captions visible above Windows applications.',
    sections: [
      { id: 'open-floating-captions', title: 'Open floating captions', paragraphs: ['The optional Windows companion can show a compact floating widget and expanded finalized captions over other applications. It shares the same desktop interpretation session and does not create another microphone stream or provider request. The widget appears after an explicitly authorized interpretation starts.'], steps: ['Pair the Native Helper on Live Meeting.', 'Choose an audio source and target language.', 'Start interpretation and approve the capture scope.', 'Expand captions from the floating pill when you need more detail.'] },
      { id: 'widget-controls', title: 'Widget controls', paragraphs: ['Use the widget to pause, resume, stop, expand captions, or open the main window. Appearance and caption settings are local UI preferences. A visible capture indicator remains while recording is active.'], note: { kind: 'warning', text: 'System audio interpretation remains captions-only until safe playback routing has been verified.' } },
    ],
  },
  {
    slug: 'meeting-intelligence', title: 'Meeting Intelligence', category: 'Workspace', description: 'Summarize finalized captions and ask grounded questions.',
    sections: [
      { id: 'prepare-a-transcript', title: 'Prepare a transcript', paragraphs: ['Transfer finalized captions from an interpretation session or select a saved session if history is enabled. Interim captions are excluded. A live session is not interrupted merely by generating a summary from its finalized snapshot.'] },
      { id: 'summary-and-questions', title: 'Generate a report or ask', paragraphs: ['Select a summary language, then explicitly choose Generate Summary. The report separates discussion points, decisions, action items, unresolved questions, and AI recommendations. Ask AI answers questions about the selected transcript with phrase references where available.'], note: { kind: 'warning', text: 'Reports are AI generated and may be inaccurate. Transcript text is sent to the configured AI provider only when you request a summary or answer.' } },
      { id: 'report-export', title: 'Export a report', paragraphs: ['Use the report controls for TXT, Markdown, or browser Print / Save PDF. Reports and Q&A remain in page memory; exporting does not automatically save them to a server.'] },
    ],
  },
  {
    slug: 'personal-glossary', title: 'Personal Glossary', category: 'Workspace', description: 'Guide names and technical terms during translation.',
    sections: [
      { id: 'add-terminology', title: 'Add a term', paragraphs: ['Open Personal Glossary and add a source term with its preferred translation. Optionally constrain the source and target languages or enable case-sensitive matching. Entries belong to your account.'] },
      { id: 'when-changes-apply', title: 'When changes apply', paragraphs: ['Glossary entries guide the AI translation prompt. Exact wording is not guaranteed. Active interpretation sessions load glossary guidance at a controlled point, so edits may require reconnecting to take effect.'], note: { kind: 'info', text: 'Glossary entries are translation guidance, not instructions for TalkBuddy to execute.' } },
    ],
  },
  {
    slug: 'supported-languages', title: 'Supported Languages', category: 'Reference', description: 'Understand translation, recognition, and voice support.',
    sections: [
      { id: 'language-options', title: 'Language options', paragraphs: ['The source and target selectors use TalkBuddy’s shared language registry. Auto-detect can read language metadata returned by speech recognition; manual source selection remains available. Recognition quality can vary by language and audio conditions.'] },
      { id: 'language-list', title: 'Available language options', paragraphs: ['The following names are read from the same registry as the application language selectors. Translation options do not guarantee a matching speech voice on every device.'] },
      { id: 'speech-availability', title: 'Speech playback availability', paragraphs: ['Translated speech uses optional configured Azure speech first, then a compatible browser voice, then captions only. Hindi and Marathi voice availability depends on configured Azure credentials or installed browser voices. TalkBuddy does not silently use a voice from another language.'] },
    ],
  },
  {
    slug: 'privacy-security', title: 'Privacy & Security', category: 'Reference', description: 'Review capture consent, history, pairing, and data handling.',
    sections: [
      { id: 'capture-consent', title: 'Capture requires your action', paragraphs: ['Browser microphone and tab capture require an explicit Start action and browser permission. The Windows companion also requires explicit capture consent. Native activity suggestions cannot start recording by themselves. Stop releases capture resources.'] },
      { id: 'history', title: 'History is opt-in', paragraphs: ['History saving is disabled by default. Turning off future saving does not delete existing saved sessions; use Translation History to delete records you no longer want. Raw audio is not persisted as a transcript.'] },
      { id: 'provider-processing', title: 'Provider processing', paragraphs: ['Completed audio phrases and translated text may be sent to configured AI providers for speech recognition, translation, or speech output. Meeting summaries and Q&A send finalized transcript text only after an explicit request. Diagnostic exports exclude conversation content and credentials.'], note: { kind: 'warning', text: 'Do not share sensitive speech unless you are comfortable with the configured provider processing it.' } },
    ],
  },
  {
    slug: 'keyboard-shortcuts', title: 'Keyboard Shortcuts', category: 'Reference', description: 'Navigate the website and control the optional Windows widget.',
    sections: [
      { id: 'website-shortcuts', title: 'Website', paragraphs: ['In the authenticated workspace, press Ctrl+K on Windows or Linux, or Command+K on macOS, to open the command palette. The documentation search uses the same shortcut while the public docs page is open.'] },
      { id: 'windows-shortcuts', title: 'Windows companion', paragraphs: ['The optional desktop companion supports configurable global shortcuts. Default bindings are Ctrl+Shift+Space for Start/Stop, Ctrl+Shift+P for Pause/Resume, Ctrl+Shift+T for captions, Ctrl+Shift+B to open TalkBuddy, and Ctrl+Shift+X for emergency Stop. Shortcuts can be disabled or changed if another app uses them.'], note: { kind: 'info', text: 'A shortcut cannot start capture until the source has been configured and explicitly authorized in the current application run.' } },
    ],
  },
  {
    slug: 'troubleshooting', title: 'Troubleshooting', category: 'Reference', description: 'Resolve permissions, connection drops, and missing speech.',
    sections: [
      { id: 'connection-errors', title: 'Fix connection errors', paragraphs: ['Check that the backend is reachable and your sign-in session is valid. If the WebSocket drops, TalkBuddy pauses capture and makes bounded reconnect attempts; it does not replay phrases whose processing state is unknown. An idle connection may close when capture is inactive.'], steps: ['Confirm the application backend is running and refresh the page.', 'Sign in again if the session expired.', 'Stop and restart interpretation if the selected device disconnected.'] },
      { id: 'no-captions', title: 'No captions', paragraphs: ['Confirm the correct input source, that the selected tab has audio enabled, and that the input level changes with real speech. Background noise, silent tracks, and provider errors can prevent finalized phrases. Check the session Diagnostics panel for safe error categories.'] },
      { id: 'missing-speech', title: 'No translated speech', paragraphs: ['Captions remain available when optional Azure speech is not configured or a compatible browser voice is unavailable. Browser autoplay policy may also require an interaction before speech playback can begin. TalkBuddy does not replace a missing language voice with an unrelated one.'] },
    ],
  },
]

export const changelogTopic: DocumentationTopic = {
  slug: 'changelog', title: 'Changelog', category: 'Reference', description: 'Development milestones and release status.',
  sections: [
    { id: 'current-status', title: 'Current status', paragraphs: ['TalkBuddy development includes browser interpretation, meeting intelligence, personal glossary, and an optional Windows desktop companion. These are development milestones, not a claim of a public production release. Real-device and hosted deployment checks remain separate release gates.'] },
    { id: 'desktop-milestones', title: 'Desktop milestones', paragraphs: ['The Windows companion includes explicit microphone or playback-endpoint capture, finalized floating captions, tray controls, optional activity hints, and website pairing. Portable packaging has been prepared, but a public installer is not advertised here.'] },
  ],
}

export function findDocumentationTopic(slug: string | undefined): DocumentationTopic | undefined {
  return slug === 'changelog' ? changelogTopic : documentationTopics.find((topic) => topic.slug === slug)
}

export function searchDocumentation(query: string): DocumentationTopic[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return [...documentationTopics, changelogTopic].filter((topic) => {
    const searchable = [topic.title, topic.description, topic.category, ...topic.sections.flatMap((section) => [section.title, ...section.paragraphs, ...(section.steps || [])])].join(' ').toLocaleLowerCase()
    return words.every((word) => searchable.includes(word))
  })
}
