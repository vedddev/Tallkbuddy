import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { MeetingInterpreter } from '../components/MeetingInterpreter'
import * as meetingAudio from '../lib/meetingAudio'
import { TranslationSocket } from '../lib/socket'
import { languageRegistry } from '../lib/languageRegistry'
import { reconnectDelayMs } from '../components/MeetingInterpreter'
import { FeatureMemoryProvider, useFeatureMemory } from '../contexts/FeatureMemoryContext'

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner-a' }, loading: false }) }))
function TranscriptProbe() { const { transcript } = useFeatureMemory(); return <output aria-label="prepared transcript">{transcript?.entries.map((entry) => entry.original).join(' | ') || 'none'}</output> }
function renderInterpreter(view: ReactElement) { return render(<FeatureMemoryProvider>{view}</FeatureMemoryProvider>) }

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

it('replaces interim revisions with the final caption and excludes previews from exports', async () => {
  vi.stubEnv('VITE_INTERIM_CAPTIONS_ENABLED', 'true')
  let preview: Parameters<typeof meetingAudio.startMeetingCapture>[6]
  let complete: Parameters<typeof meetingAudio.startMeetingCapture>[0] | undefined
  vi.spyOn(meetingAudio, 'startMeetingCapture').mockImplementation(async (...args) => {
    complete = args[0]
    preview = args[6]
    return { pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined), setOriginalMuted: vi.fn().mockResolvedValue(false), originalMuteSupported: false }
  })
  class FakeWebSocket {
    static OPEN = 1
    static latest: FakeWebSocket
    readyState = 0
    bufferedAmount = 0
    sent: (string | ArrayBuffer)[] = []
    onopen: (() => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    onclose: ((event: { code: number }) => void) | null = null
    onerror: (() => void) | null = null
    constructor(_url: string) { FakeWebSocket.latest = this }
    send(value: string | ArrayBuffer) { this.sent.push(value) }
    close() { this.readyState = 3; this.onclose?.({ code: 1000 }) }
    open() { this.readyState = 1; this.onopen?.() }
    receive(value: object) { this.onmessage?.({ data: JSON.stringify(value) }) }
  }
  vi.stubGlobal('WebSocket', FakeWebSocket)
  render(<FeatureMemoryProvider><MemoryRouter><MeetingInterpreter preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /><TranscriptProbe /></MemoryRouter></FeatureMemoryProvider>)
  fireEvent.click(screen.getByLabelText(/Experimental interim captions/))
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(FakeWebSocket.latest).toBeDefined())
  await act(async () => { FakeWebSocket.latest.open(); FakeWebSocket.latest.receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav', interim_captions: true }) })
  const phraseId = crypto.randomUUID()
  act(() => { expect(preview?.(new ArrayBuffer(44), phraseId, 1)).toBe(true) })
  act(() => FakeWebSocket.latest.receive({ type: 'interim_caption', phrase_id: phraseId, revision: 1, text: 'Hel', is_final: false, detected_language: 'mr' }))
  expect(screen.getByLabelText('Provisional caption')).toHaveTextContent('Hel')
  expect(screen.getByLabelText('Provisional caption')).toHaveTextContent('Marathi')
  expect(screen.getByRole('button', { name: 'Download TXT' })).toBeDisabled()
  act(() => FakeWebSocket.latest.receive({ type: 'interim_caption', phrase_id: phraseId, revision: 0, text: 'Old', is_final: false }))
  expect(screen.queryByText('Old')).not.toBeInTheDocument()
  act(() => FakeWebSocket.latest.receive({ type: 'interim_caption', phrase_id: phraseId, revision: 2, text: 'Hello', is_final: false }))
  expect(screen.getByLabelText('Provisional caption')).toHaveTextContent('Hello')
  act(() => complete?.(new ArrayBuffer(44), { speechEndAtMs: 1200, captureDurationMs: 900, phraseId }))
  act(() => FakeWebSocket.latest.receive({ type: 'result', chunk_id: 1, original: 'Hello everyone', translated: 'नमस्ते सभी को', detected_language: 'en', target_language: 'hi', processing_time_ms: 20 }))
  expect(screen.queryByLabelText('Provisional caption')).not.toBeInTheDocument()
  expect(screen.getByText('Hello everyone')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Download TXT' })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Prepare finalized transcript' }))
  expect(screen.getByLabelText('prepared transcript')).toHaveTextContent('Hello everyone')
  expect(screen.getByLabelText('prepared transcript')).not.toHaveTextContent('Hel |')
  act(() => FakeWebSocket.latest.receive({ type: 'interim_caption', phrase_id: phraseId, revision: 3, text: 'Late', is_final: false }))
  expect(screen.queryByText('Late')).not.toBeInTheDocument()
})

it('bounds exponential reconnect delay with jitter', () => {
  expect(reconnectDelayMs(0, 0)).toBe(800)
  expect(reconnectDelayMs(1, 0.5)).toBe(2000)
  expect(reconnectDelayMs(2, 1)).toBe(4000)
  expect(reconnectDelayMs(50, 1)).toBe(4000)
})

it('pauses on a dropped connection, reconnects once, and never replays the old phrase', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0)
  const capture = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined), setOriginalMuted: vi.fn().mockResolvedValue(false), originalMuteSupported: false }
  vi.spyOn(meetingAudio, 'startMeetingCapture').mockResolvedValue(capture)
  class FakeWebSocket {
    static OPEN = 1
    static instances: FakeWebSocket[] = []
    readyState = 0
    sent: (string | ArrayBuffer)[] = []
    onopen: (() => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    onclose: ((event: { code: number }) => void) | null = null
    onerror: (() => void) | null = null
    constructor(_url: string) { FakeWebSocket.instances.push(this) }
    send(value: string | ArrayBuffer) { this.sent.push(value) }
    close(code = 1000) { this.readyState = 3; this.onclose?.({ code }) }
    open() { this.readyState = 1; this.onopen?.() }
    receive(value: object) { this.onmessage?.({ data: JSON.stringify(value) }) }
  }
  vi.stubGlobal('WebSocket', FakeWebSocket)
  const view = renderInterpreter(<MemoryRouter><MeetingInterpreter preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
  await act(async () => { FakeWebSocket.instances[0].open(); FakeWebSocket.instances[0].receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav' }) })
  await waitFor(() => expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument())
  act(() => FakeWebSocket.instances[0].close(1012))
  expect(screen.getByRole('status', { name: 'Reconnecting' })).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('server restarted')
  fireEvent.click(screen.getByText(/Diagnostics/))
  expect(screen.getByText('WebSocket disconnects').nextElementSibling).toHaveTextContent('1')
  await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2), { timeout: 2500 })
  await act(async () => { FakeWebSocket.instances[1].open(); FakeWebSocket.instances[1].receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav' }) })
  await waitFor(() => expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument())
  expect(capture.pause).toHaveBeenCalled()
  expect(capture.resume).toHaveBeenCalledTimes(2)
  expect(FakeWebSocket.instances[1].sent).toHaveLength(1)
  view.unmount() // Navigation or logout must close the recovered socket and capture.
  expect(capture.stop).toHaveBeenCalledOnce()
  expect(FakeWebSocket.instances).toHaveLength(2)
})

it('cancels a pending reconnect on explicit Stop without reopening capture', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0)
  const capture = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined), setOriginalMuted: vi.fn().mockResolvedValue(false), originalMuteSupported: false }
  const startCapture = vi.spyOn(meetingAudio, 'startMeetingCapture').mockResolvedValue(capture)
  class FakeWebSocket {
    static OPEN = 1
    static instances: FakeWebSocket[] = []
    readyState = 0
    onopen: (() => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    onclose: ((event: { code: number }) => void) | null = null
    onerror: (() => void) | null = null
    constructor(_url: string) { FakeWebSocket.instances.push(this) }
    send(_value: string | ArrayBuffer) {}
    close(code = 1000) { this.readyState = 3; this.onclose?.({ code }) }
    open() { this.readyState = 1; this.onopen?.() }
    receive(value: object) { this.onmessage?.({ data: JSON.stringify(value) }) }
  }
  vi.stubGlobal('WebSocket', FakeWebSocket)
  renderInterpreter(<MemoryRouter><MeetingInterpreter preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
  await act(async () => { FakeWebSocket.instances[0].open(); FakeWebSocket.instances[0].receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav' }) })
  await waitFor(() => expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument())
  act(() => FakeWebSocket.instances[0].close(1006))
  expect(screen.getByRole('status', { name: 'Reconnecting' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Stop session' }))
  await waitFor(() => expect(capture.stop).toHaveBeenCalledOnce())
  await new Promise((resolve) => window.setTimeout(resolve, 1100))
  expect(FakeWebSocket.instances).toHaveLength(1)
  expect(startCapture).toHaveBeenCalledOnce()
})

it('starts microphone mode only after a click, uses the selected device, and stops capture', async () => {
  const capture = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined), setOriginalMuted: vi.fn().mockResolvedValue(false), originalMuteSupported: false }
  const startCapture = vi.spyOn(meetingAudio, 'startMicrophoneCapture').mockResolvedValue(capture)
  vi.spyOn(TranslationSocket.prototype, 'connect').mockResolvedValue(undefined)
  vi.spyOn(TranslationSocket.prototype, 'stop').mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { enumerateDevices: vi.fn().mockResolvedValue([{ kind: 'audioinput', deviceId: 'mic-1', label: 'USB microphone' }]) } })
  renderInterpreter(<MemoryRouter><MeetingInterpreter mode="microphone" preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /></MemoryRouter>)
  expect(startCapture).not.toHaveBeenCalled()
  await waitFor(() => expect(screen.getByLabelText('Microphone device').querySelector('option[value="mic-1"]')).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: /^Choose Microphone device:/ }))
  fireEvent.click(screen.getByRole('option', { name: /USB microphone/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(startCapture).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), expect.any(Function), 'mic-1', expect.any(Function), expect.any(Function), undefined, expect.any(Function)))
  await waitFor(() => expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  expect(capture.pause).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
  fireEvent.click(screen.getByRole('button', { name: 'Stop session' }))
  await waitFor(() => expect(capture.stop).toHaveBeenCalledOnce())
})

it('mutes only the selected microphone and stops when that device disappears', async () => {
  const capture = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined),
    setOriginalMuted: vi.fn().mockResolvedValue(false), originalMuteSupported: false, setInputMuted: vi.fn() }
  vi.spyOn(meetingAudio, 'startMicrophoneCapture').mockResolvedValue(capture)
  vi.spyOn(TranslationSocket.prototype, 'connect').mockResolvedValue(undefined)
  let devices = [{ kind: 'audioinput', deviceId: 'mic-1', label: 'USB microphone' }]
  let deviceChange: (() => void) | undefined
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    enumerateDevices: vi.fn(async () => devices),
    addEventListener: vi.fn((_name: string, handler: () => void) => { deviceChange = handler }),
    removeEventListener: vi.fn(),
  } })
  renderInterpreter(<MemoryRouter><MeetingInterpreter mode="microphone" preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /></MemoryRouter>)
  await waitFor(() => expect(screen.getByLabelText('Microphone device').querySelector('option[value="mic-1"]')).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: /^Choose Microphone device:/ }))
  fireEvent.click(screen.getByRole('option', { name: /USB microphone/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument())
  expect(capture.setInputMuted).toHaveBeenCalledWith(false)
  fireEvent.click(screen.getByRole('switch', { name: /Mute microphone/ }))
  expect(capture.setInputMuted).toHaveBeenLastCalledWith(true)
  expect(screen.getByText('Microphone: Muted')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('switch', { name: /Mute microphone/ }))
  expect(capture.setInputMuted).toHaveBeenLastCalledWith(false)
  devices = [{ kind: 'audioinput', deviceId: 'mic-2', label: 'Other microphone' }]
  await act(async () => deviceChange?.())
  await waitFor(() => expect(capture.stop).toHaveBeenCalledOnce())
  expect(screen.getByText(/selected microphone disconnected/)).toBeInTheDocument()
})

it('suppresses microphone capture only while translated speech is audible and ignores late callbacks after stop', async () => {
  const capture = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined),
    setOriginalMuted: vi.fn().mockResolvedValue(false), originalMuteSupported: false, setInputMuted: vi.fn() }
  vi.spyOn(meetingAudio, 'startMicrophoneCapture').mockResolvedValue(capture)
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { enumerateDevices: vi.fn().mockResolvedValue([]) } })
  const utterances: { onstart: (() => void) | null; onerror: (() => void) | null; onend: (() => void) | null }[] = []
  class Utterance {
    lang = ''; voice = null; rate = 1
    onstart: (() => void) | null = null
    onerror: (() => void) | null = null
    onend: (() => void) | null = null
    constructor(public text: string) {}
  }
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
  Object.assign(window.speechSynthesis, { getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }], speak: (item: Utterance) => utterances.push(item), pause: vi.fn(), resume: vi.fn(), cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() })
  class FakeWebSocket {
    static OPEN = 1
    static latest: FakeWebSocket
    readyState = 0
    onopen: (() => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    onclose: ((event: { code: number }) => void) | null = null
    onerror: (() => void) | null = null
    constructor(_url: string) { FakeWebSocket.latest = this }
    send(_payload: string | ArrayBuffer) {}
    close() { this.readyState = 3; this.onclose?.({ code: 1000 }) }
    open() { this.readyState = 1; this.onopen?.() }
    receive(message: object) { this.onmessage?.({ data: JSON.stringify(message) }) }
  }
  vi.stubGlobal('WebSocket', FakeWebSocket)
  renderInterpreter(<MemoryRouter><MeetingInterpreter mode="microphone" preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /></MemoryRouter>)
  fireEvent.click(screen.getByText('Advanced settings'))
  fireEvent.click(screen.getByRole('switch', { name: /Suppress microphone during translated speech/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(FakeWebSocket.latest).toBeDefined())
  await act(async () => { FakeWebSocket.latest.open(); FakeWebSocket.latest.receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav' }) })
  act(() => FakeWebSocket.latest.receive({ type: 'result', chunk_id: 1, original: 'Hello', translated: 'Namaste', detected_language: 'en', target_language: 'hi', processing_time_ms: 1 }))
  act(() => FakeWebSocket.latest.receive({ type: 'speech_error', chunk_id: 1, code: 'speech_unavailable', message: 'Unavailable' }))
  expect(utterances).toHaveLength(1)
  expect(capture.setInputMuted).toHaveBeenLastCalledWith(false)
  act(() => utterances[0].onstart?.())
  expect(capture.setInputMuted).toHaveBeenLastCalledWith(true)
  expect(screen.getByText('Microphone: Suppressed during translated speech')).toBeInTheDocument()
  act(() => utterances[0].onerror?.())
  expect(capture.setInputMuted).toHaveBeenLastCalledWith(false)
  fireEvent.click(screen.getByRole('button', { name: 'Stop session' }))
  await waitFor(() => expect(capture.stop).toHaveBeenCalledOnce())
  const calls = capture.setInputMuted.mock.calls.length
  act(() => utterances[0].onstart?.())
  expect(capture.setInputMuted).toHaveBeenCalledTimes(calls)
})

it('shows microphone permission denial and does not connect', async () => {
  vi.spyOn(meetingAudio, 'startMicrophoneCapture').mockRejectedValue(new Error('Microphone access was denied. Allow microphone access in browser site settings and try again.'))
  const connect = vi.spyOn(TranslationSocket.prototype, 'connect')
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { enumerateDevices: vi.fn().mockResolvedValue([]) } })
  renderInterpreter(<MemoryRouter><MeetingInterpreter mode="microphone" preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Microphone access was denied'))
  expect(connect).not.toHaveBeenCalled()
})

it('asks for tab capture from Start and shows a useful permission error', async () => {
  const getDisplayMedia = vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError'))
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getDisplayMedia } })
  renderInterpreter(<MemoryRouter><MeetingInterpreter preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Tab sharing was denied'))
  expect(getDisplayMedia).toHaveBeenCalledOnce()
  expect(getDisplayMedia).toHaveBeenCalledWith(expect.objectContaining({ video: expect.any(Object), audio: expect.any(Object) }))
})

it('keeps the selected language and sends it through the WebSocket configuration', async () => {
  vi.spyOn(meetingAudio, 'startMeetingCapture').mockResolvedValue({
    pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined),
    setOriginalMuted: vi.fn().mockResolvedValue(true), originalMuteSupported: true,
  })
  const connect = vi.spyOn(TranslationSocket.prototype, 'connect').mockResolvedValue(undefined)
  renderInterpreter(<MemoryRouter><MeetingInterpreter preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /></MemoryRouter>)
  const target = screen.getByLabelText('Interpret') as HTMLSelectElement
  const options = Array.from(target.options).filter((option) => option.value !== 'auto')
  expect(options.map((option) => option.value)).toEqual(languageRegistry.map((entry) => entry.code))
  expect(options.every((option) => !option.disabled)).toBe(true)
  fireEvent.change(target, { target: { value: 'zh-CN' } })
  fireEvent.change(screen.getByLabelText('Meeting language'), { target: { value: 'auto' } })
  expect(target.value).toBe('zh-CN')
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(connect).toHaveBeenCalledOnce())
  expect(connect.mock.calls[0][0]).toMatchObject({ target_language: 'zh-CN', source_language: 'auto' })
})

it('keeps translated captions visible when the selected browser voice is missing', async () => {
  vi.spyOn(meetingAudio, 'startMeetingCapture').mockResolvedValue({
    pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined),
    setOriginalMuted: vi.fn().mockResolvedValue(true), originalMuteSupported: true,
  })
  Object.assign(window.speechSynthesis, { getVoices: () => [], pause: vi.fn(), resume: vi.fn() })
  class FakeWebSocket {
    static OPEN = 1
    static latest: FakeWebSocket
    readyState = 0
    onopen: (() => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    onclose: ((event: { code: number }) => void) | null = null
    onerror: (() => void) | null = null
    constructor(_url: string) { FakeWebSocket.latest = this }
    send(_payload: string | ArrayBuffer) {}
    close() { this.readyState = 3; this.onclose?.({ code: 1000 }) }
    open() { this.readyState = 1; this.onopen?.() }
    receive(message: object) { this.onmessage?.({ data: JSON.stringify(message) }) }
  }
  vi.stubGlobal('WebSocket', FakeWebSocket)
  renderInterpreter(<MemoryRouter><MeetingInterpreter preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Interpret'), { target: { value: 'ja' } })
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(FakeWebSocket.latest).toBeDefined())
  await act(async () => {
    FakeWebSocket.latest.open()
    FakeWebSocket.latest.receive({ type: 'ready', target_language: 'ja', source_language: 'en', audio_format: 'wav' })
  })
  await waitFor(() => expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument())
  act(() => FakeWebSocket.latest.receive({ type: 'processing', chunk_id: 1 }))
  expect(screen.getByRole('status', { name: 'Processing' })).toBeInTheDocument()
  const longTranslation = 'おはようございます。'.repeat(50)
  const longOriginal = '这是一个完整的句子。'.repeat(50)
  act(() => FakeWebSocket.latest.receive({
    type: 'result', chunk_id: 1, original: longOriginal, translated: longTranslation,
    detected_language: 'en', target_language: 'ja', processing_time_ms: 20,
  }))
  act(() => FakeWebSocket.latest.receive({ type: 'speech_error', chunk_id: 1, code: 'speech_unavailable', message: 'Translated speech is unavailable' }))
  expect(screen.getByText(longTranslation)).toHaveClass('break-words')
  expect(screen.getByText(longOriginal)).toBeInTheDocument()
  expect(screen.getByText(/Completed phrase 1 · English/)).toBeInTheDocument()
  expect(screen.getAllByText(/Received /)).toHaveLength(2)
  expect(screen.getByText(/No matching browser voice is installed/)).toBeInTheDocument()
  expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument()
  const translatedList = screen.getByRole('list', { name: 'Translated speech' })
  Object.defineProperty(translatedList, 'scrollHeight', { configurable: true, value: 1000 })
  Object.defineProperty(translatedList, 'clientHeight', { configurable: true, value: 200 })
  translatedList.scrollTop = 100
  fireEvent.scroll(translatedList)
  act(() => FakeWebSocket.latest.receive({ type: 'result', chunk_id: 2, original: 'धन्यवाद', translated: 'ありがとうございます', detected_language: 'mr', language_detection_source: 'stt', target_language: 'ja', processing_time_ms: 20 }))
  expect(screen.getByText(/Completed phrase 2 · Marathi/)).toBeInTheDocument()
  act(() => FakeWebSocket.latest.receive({ type: 'result', chunk_id: 3, original: 'Unknown source', translated: '訳', detected_language: null, language_detection_source: 'unknown', target_language: 'ja', processing_time_ms: 20 }))
  expect(screen.getByText(/Completed phrase 3 · Unknown language/)).toBeInTheDocument()
  expect(translatedList.scrollTop).toBe(100)
  await act(async () => FakeWebSocket.latest.receive({ type: 'error', code: 'provider_unavailable', message: 'AI service failed', recoverable: false, chunk_id: 4, original: 'Original survives', detected_language: 'en', language_detection_source: 'stt' }))
  expect(screen.getByRole('alert')).toHaveTextContent('AI translation is temporarily unavailable')
  expect(screen.getByText('Original survives')).toBeInTheDocument()
  expect(screen.getByText('Translation unavailable for this phrase.')).toBeInTheDocument()
  expect(screen.getByRole('status', { name: 'Error' })).toBeInTheDocument()
  expect(screen.getByText(longTranslation)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Download TXT' })).toBeEnabled()
  expect(screen.getByText('4 phrases')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Clear captions' }))
  expect(screen.getByRole('button', { name: 'Download TXT' })).toBeDisabled()
  expect(screen.getByText('0 phrases')).toBeInTheDocument()
})

it('shares a tab first, then starts, pauses, resumes, and stops without duplicate starts', async () => {
  const capture = {
    pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined),
    setOriginalMuted: vi.fn().mockResolvedValue(true), originalMuteSupported: true,
  }
  vi.spyOn(meetingAudio, 'startMeetingCapture').mockResolvedValue(capture)
  const connect = vi.spyOn(TranslationSocket.prototype, 'connect').mockResolvedValue(undefined)
  vi.spyOn(TranslationSocket.prototype, 'stop').mockResolvedValue(undefined)
  renderInterpreter(<MemoryRouter><MeetingInterpreter preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Share browser tab with audio' }))
  await waitFor(() => expect(screen.getByRole('status', { name: 'Tab shared' })).toBeInTheDocument())
  expect(connect).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Interpret'), { target: { value: 'mr' } })
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(screen.getByRole('status', { name: 'Listening' })).toBeInTheDocument())
  expect(connect).toHaveBeenCalledTimes(1)
  expect(connect.mock.calls[0][0].target_language).toBe('mr')
  expect(screen.getByLabelText('Interpret')).toBeDisabled()
  expect(capture.resume).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  expect(screen.getByRole('status', { name: 'Paused' })).toBeInTheDocument()
  expect(capture.pause).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
  expect(capture.resume).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole('button', { name: 'Stop session' }))
  await waitFor(() => expect(capture.stop).toHaveBeenCalledOnce())
  expect(screen.getByRole('status', { name: 'Idle' })).toBeInTheDocument()
})

it('shows missing tab audio and connection failures while cleaning up capture', async () => {
  const capture = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined), setOriginalMuted: vi.fn().mockResolvedValue(true), originalMuteSupported: true }
  const startCapture = vi.spyOn(meetingAudio, 'startMeetingCapture').mockRejectedValueOnce(new Error('No tab audio was shared. Select a browser tab and enable Share tab audio.')).mockResolvedValue(capture)
  vi.spyOn(TranslationSocket.prototype, 'connect').mockRejectedValue(new Error('Unable to connect to translation. Check that the backend is running.'))
  renderInterpreter(<MemoryRouter><MeetingInterpreter preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No tab audio was shared'))
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  await waitFor(() => expect(startCapture).toHaveBeenCalledTimes(2))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Unable to connect to translation'))
  expect(capture.stop).toHaveBeenCalledOnce()
  expect(screen.getByRole('status', { name: 'Error' })).toBeInTheDocument()
})

it('shows permission-request state and a specific session authentication failure', async () => {
  let grant!: (capture: meetingAudio.MeetingCapture) => void
  const capture = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined), setOriginalMuted: vi.fn().mockResolvedValue(true), originalMuteSupported: true }
  vi.spyOn(meetingAudio, 'startMeetingCapture').mockReturnValue(new Promise((resolve) => { grant = resolve }))
  vi.spyOn(TranslationSocket.prototype, 'connect').mockRejectedValue(new Error('Your session expired. Sign in again.'))
  renderInterpreter(<MemoryRouter><MeetingInterpreter preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Start interpretation' }))
  expect(screen.getByRole('status', { name: 'Requesting tab permission' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Start interpretation' })).toBeDisabled()
  await act(async () => grant(capture))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Your session expired'))
  expect(capture.stop).toHaveBeenCalledOnce()
})

it('warns when original-tab muting is unsupported and keeps captions mode available', async () => {
  vi.spyOn(meetingAudio, 'startMeetingCapture').mockResolvedValue({
    pause: vi.fn(), resume: vi.fn(), stop: vi.fn().mockResolvedValue(undefined),
    setOriginalMuted: vi.fn().mockResolvedValue(false), originalMuteSupported: false,
  })
  renderInterpreter(<MemoryRouter><MeetingInterpreter preferences={null} microphoneActive={false} onActiveChange={vi.fn()} /></MemoryRouter>)
  fireEvent.click(screen.getByText('Advanced settings'))
  fireEvent.click(screen.getByRole('switch', { name: /Mute original tab audio/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Share browser tab with audio' }))
  await waitFor(() => expect(screen.getByText(/cannot mute the source tab/)).toBeInTheDocument())
  expect(screen.getByRole('switch', { name: /Mute original tab audio/ })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Start interpretation' })).toBeEnabled()
})
