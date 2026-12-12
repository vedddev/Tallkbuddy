import { afterEach, describe, expect, it, vi } from 'vitest'
import { TranslationSocket, socketCloseMessage, resolveWebSocketOrigin } from '../lib/socket'
import { languageRegistry } from '../lib/languageRegistry'
import type { SocketMessage } from '../lib/types'

class FakeWebSocket {
  static OPEN = 1
  static instance: FakeWebSocket
  readyState = 0
  bufferedAmount = 0
  sent: (string | ArrayBuffer)[] = []
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null
  constructor(public url: string) { FakeWebSocket.instance = this }
  send(payload: string | ArrayBuffer) { this.sent.push(payload) }
  close() { this.readyState = 3; this.onclose?.({ code: 1000 }) }
  open() { this.readyState = 1; this.onopen?.() }
  receive(message: object) { this.onmessage?.({ data: JSON.stringify(message) }) }
}

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('translation socket protocol', () => {
  it('requires an exact HTTPS origin for split production WebSockets', () => {
    expect(resolveWebSocketOrigin('https://api.example', 'https://app.example', true)).toBe('https://api.example')
    expect(() => resolveWebSocketOrigin('http://api.example', 'https://app.example', true)).toThrow()
    expect(() => resolveWebSocketOrigin('https://api.example/path', 'https://app.example', true)).toThrow()
    expect(() => resolveWebSocketOrigin('https://user:password@api.example', 'https://app.example', true)).toThrow()
  })
  it('obtains a same-origin one-use ticket before opening direct WSS', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_WS_ORIGIN', 'https://backend.example')
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const fetchMock = vi.fn().mockResolvedValue({ status: 200, ok: true, json: async () => ({ ticket: 'one-use-ticket', expires_in: 30 }) })
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'talkbuddy_csrf=csrf-test-value'
    const { TranslationSocket: SplitSocket } = await import('../lib/socket')
    const previous = FakeWebSocket.instance
    const socket = new SplitSocket({ onMessage: vi.fn(), onClose: vi.fn(), onDrop: vi.fn() })
    const connected = socket.connect({ source_language: 'auto', target_language: 'hi', save_history: false })
    await vi.waitFor(() => expect(FakeWebSocket.instance).not.toBe(previous))
    const transport = FakeWebSocket.instance
    expect(transport.url).toBe('wss://backend.example/ws/translate')
    expect(fetchMock).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/api/ws-ticket' }), expect.objectContaining({ method: 'POST', credentials: 'include' }))
    transport.open()
    expect(JSON.parse(transport.sent[0] as string)).toEqual({ type: 'authenticate', ticket: 'one-use-ticket' })
    expect(JSON.parse(transport.sent[1] as string).type).toBe('start')
    transport.receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav' })
    await connected
    socket.close()
  })
  it('cancels a pending ticket request on Stop without opening WSS', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_WS_ORIGIN', 'https://backend.example')
    const openSocket = vi.fn()
    vi.stubGlobal('WebSocket', openSocket)
    vi.stubGlobal('fetch', vi.fn((_url: URL, options: RequestInit) => new Promise((_resolve, reject) => {
      options.signal?.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')))
    })))
    document.cookie = 'talkbuddy_csrf=csrf-test-value'
    const { TranslationSocket: SplitSocket } = await import('../lib/socket')
    const socket = new SplitSocket({ onMessage: vi.fn(), onClose: vi.fn(), onDrop: vi.fn() })
    const connecting = socket.connect({ source_language: 'auto', target_language: 'hi', save_history: false })
    socket.close()
    await expect(connecting).rejects.toThrow(/cancelled/i)
    expect(openSocket).not.toHaveBeenCalled()
  })
  it('distinguishes transport reset, restart, policy rejection, and intentional Stop', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const onClose = vi.fn()
    const socket = new TranslationSocket({ onMessage: vi.fn(), onClose, onDrop: vi.fn() })
    const connected = socket.connect({ source_language: 'auto', target_language: 'hi', save_history: false })
    const transport = FakeWebSocket.instance
    transport.open()
    transport.receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav' })
    await connected
    transport.onclose?.({ code: 1006 })
    expect(onClose).toHaveBeenCalledWith(expect.stringMatching(/interrupted unexpectedly/i))
    expect(socketCloseMessage(1012)).toMatch(/server restarted/i)
    expect(socketCloseMessage(1008)).toMatch(/session expired/i)
    expect(socketCloseMessage(1013)).toMatch(/busy/i)
    expect(socketCloseMessage(1000)).not.toMatch(/interrupted unexpectedly/i)
    const next = socket.connect({ source_language: 'auto', target_language: 'hi', save_history: false })
    const resumed = FakeWebSocket.instance
    resumed.open()
    resumed.receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav' })
    await next
    await socket.stop()
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('sends authenticated idle heartbeats without audio and stops them on close', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    vi.useFakeTimers()
    try {
      const onMessage = vi.fn()
      const socket = new TranslationSocket({ onMessage, onClose: vi.fn(), onDrop: vi.fn() })
      const connected = socket.connect({ source_language: 'auto', target_language: 'hi', save_history: false })
      const transport = FakeWebSocket.instance
      transport.open()
      transport.receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav' })
      await connected
      vi.advanceTimersByTime(20_000)
      expect(JSON.parse(transport.sent.at(-1) as string)).toEqual({ type: 'ping' })
      transport.receive({ type: 'pong' })
      expect(onMessage).toHaveBeenCalledTimes(1) // ready only
      socket.close()
      const sent = transport.sent.length
      vi.advanceTimersByTime(40_000)
      expect(transport.sent).toHaveLength(sent)
    } finally { vi.useRealTimers() }
  })
  it('keeps interim WAVs best-effort, separate from the final queue, and disabled on old servers', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const onMessage = vi.fn()
    const socket = new TranslationSocket({ onMessage, onClose: vi.fn(), onDrop: vi.fn() })
    const config = { source_language: 'auto' as const, target_language: 'hi' as const, save_history: false, interim_captions: true }
    let connected = socket.connect(config)
    let transport = FakeWebSocket.instance
    transport.open()
    expect(JSON.parse(transport.sent[0] as string).interim_captions).toBe(true)
    transport.receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav' })
    await connected
    expect(socket.interimAvailable()).toBe(false)
    expect(socket.sendInterim(new ArrayBuffer(44), crypto.randomUUID(), 1)).toBe(false)
    connected = socket.connect(config)
    transport = FakeWebSocket.instance
    transport.open()
    transport.receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav', interim_captions: true })
    await connected
    const phraseId = crypto.randomUUID()
    expect(socket.sendInterim(new ArrayBuffer(44), phraseId, 1)).toBe(true)
    expect(socket.sendInterim(new ArrayBuffer(44), phraseId, 2)).toBe(false)
    expect(JSON.parse(transport.sent[1] as string)).toEqual({ type: 'interim_audio', phrase_id: phraseId, revision: 1, audio_format: 'wav' })
    expect(transport.sent[2]).toBeInstanceOf(ArrayBuffer)
    expect(socket.queueDepth()).toBe(0)
    transport.receive({ type: 'interim_caption', phrase_id: phraseId, revision: 1, text: 'Hello', is_final: false })
    expect(onMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'interim_caption', text: 'Hello' }))
    expect(socket.sendInterim(new ArrayBuffer(44), phraseId, 2)).toBe(true)
    socket.cancelInterim()
    expect(JSON.parse(transport.sent.at(-1) as string)).toEqual({ type: 'interim_cancel', phrase_id: phraseId })
    socket.close()
    onMessage.mockClear()
    transport.receive({ type: 'interim_caption', phrase_id: phraseId, revision: 2, text: 'Late', is_final: false })
    expect(onMessage).not.toHaveBeenCalled()
  })
  it('cancels an in-flight phrase immediately without replaying queued audio', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const changes: number[] = []
    const socket = new TranslationSocket({ onMessage: vi.fn(), onClose: vi.fn(), onDrop: vi.fn(), onQueueChange: (depth) => changes.push(depth) })
    const connected = socket.connect({ source_language: 'auto', target_language: 'hi', save_history: false })
    const transport = FakeWebSocket.instance
    transport.open(); transport.receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav' })
    await connected
    socket.sendAudio(new ArrayBuffer(44)); socket.sendAudio(new ArrayBuffer(46))
    expect(socket.queueDepth()).toBe(2)
    await socket.stop()
    expect(socket.queueDepth()).toBe(0)
    expect(changes.at(-1)).toBe(0)
    expect(transport.sent).toHaveLength(3)
    expect(JSON.parse(transport.sent[2] as string)).toEqual({ type: 'stop' })
  })

  it('ignores stale responses from a replaced connection', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const onMessage = vi.fn()
    const socket = new TranslationSocket({ onMessage, onClose: vi.fn(), onDrop: vi.fn() })
    const config = { source_language: 'auto' as const, target_language: 'hi' as const, save_history: false }
    const firstReady = socket.connect(config)
    const first = FakeWebSocket.instance
    first.open(); first.receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav' }); await firstReady
    const secondReady = socket.connect(config)
    const second = FakeWebSocket.instance
    second.open(); second.receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav' }); await secondReady
    onMessage.mockClear()
    first.receive({ type: 'result', chunk_id: 1, original: 'stale', translated: 'stale', detected_language: 'en', target_language: 'hi', processing_time_ms: 1 })
    expect(onMessage).not.toHaveBeenCalled()
    socket.close()
  })
  it('waits for optional generated speech before submitting the next phrase', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const socket = new TranslationSocket({ onMessage: vi.fn(), onClose: vi.fn(), onDrop: vi.fn() })
    const connected = socket.connect({ source_language: 'auto', target_language: 'hi', save_history: false, synthesize_speech: true })
    const transport = FakeWebSocket.instance
    transport.open()
    expect(JSON.parse(transport.sent[0] as string).synthesize_speech).toBe(true)
    transport.receive({ type: 'ready', target_language: 'hi', source_language: null, audio_format: 'wav' })
    await connected
    socket.sendAudio(new ArrayBuffer(44))
    socket.sendAudio(new ArrayBuffer(46))
    transport.receive({ type: 'result', chunk_id: 1, original: 'Hello', translated: 'नमस्ते', detected_language: 'en', target_language: 'hi', processing_time_ms: 10 })
    expect(transport.sent).toHaveLength(2)
    transport.receive({ type: 'speech_audio', chunk_id: 1, audio_format: 'wav', audio_base64: 'encoded', preparation_time_ms: 50 })
    expect((transport.sent[2] as ArrayBuffer).byteLength).toBe(46)
    socket.close()
  })

  it('explains missing Azure configuration without falling back silently', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const socket = new TranslationSocket({ onMessage: vi.fn(), onClose: vi.fn(), onDrop: vi.fn() })
    const connected = socket.connect({ source_language: 'auto', target_language: 'hi', save_history: false, synthesize_speech: true })
    FakeWebSocket.instance.open()
    FakeWebSocket.instance.receive({ type: 'error', code: 'speech_unavailable', message: 'Translated speech is unavailable', recoverable: true })
    await expect(connected).rejects.toThrow('Azure speech is not configured')
  })
  it('restarts on the same authenticated socket without Azure when automatic fallback is allowed', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const socket = new TranslationSocket({ onMessage: vi.fn(), onClose: vi.fn(), onDrop: vi.fn() })
    const connected = socket.connect({ source_language: 'auto', target_language: 'mr', save_history: false, synthesize_speech: true, allow_speech_fallback: true })
    const transport = FakeWebSocket.instance
    transport.open()
    transport.receive({ type: 'error', code: 'speech_unavailable', message: 'Speech service is not configured', recoverable: true })
    expect(JSON.parse(transport.sent[1] as string)).toEqual({ type: 'start', target_language: 'mr', audio_format: 'wav', save_history: false })
    transport.receive({ type: 'ready', target_language: 'mr', source_language: null, audio_format: 'wav' })
    await connected
    expect(socket.usedSpeechFallback()).toBe(true)
    socket.close()
  })
  it.each(languageRegistry)('serializes $code as the selected WebSocket target', async (entry) => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const socket = new TranslationSocket({ onMessage: vi.fn(), onClose: vi.fn(), onDrop: vi.fn() })
    const connected = socket.connect({ source_language: 'auto', target_language: entry.code, save_history: false })
    const transport = FakeWebSocket.instance
    transport.open()
    expect(JSON.parse(transport.sent[0] as string).target_language).toBe(entry.code)
    transport.receive({ type: 'ready', target_language: entry.code, source_language: null, audio_format: 'wav' })
    await connected
    socket.close()
  })

  it('starts with cookies in the handshake, sends WAV chunks sequentially, and stops', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const messages: SocketMessage[] = []
    const socket = new TranslationSocket({ onMessage: (message) => messages.push(message), onClose: vi.fn(), onDrop: vi.fn() })
    const connected = socket.connect({ source_language: 'auto', target_language: 'fr', save_history: false })
    const transport = FakeWebSocket.instance
    expect(transport.url).toContain('/ws/translate')
    expect(transport.url).not.toContain('token=')
    transport.open()
    expect(JSON.parse(transport.sent[0] as string)).toEqual({ type: 'start', target_language: 'fr', audio_format: 'wav', save_history: false })
    transport.receive({ type: 'ready', target_language: 'fr', source_language: null, audio_format: 'wav' })
    await connected
    const first = new ArrayBuffer(44)
    const second = new ArrayBuffer(46)
    socket.sendAudio(first)
    socket.sendAudio(second)
    expect(transport.sent).toHaveLength(2)
    transport.receive({ type: 'result', chunk_id: 1, original: 'Hello', translated: 'Bonjour', detected_language: 'en', target_language: 'fr', processing_time_ms: 10 })
    expect(transport.sent[2]).toBe(second)
    transport.receive({ type: 'result', chunk_id: 2, original: 'Next', translated: 'Suivant', detected_language: 'en', target_language: 'fr', processing_time_ms: 10 })
    await socket.stop()
    expect(JSON.parse(transport.sent[3] as string)).toEqual({ type: 'stop' })
    expect(messages.filter((message) => message.type === 'result')).toHaveLength(2)
  })

  it('associates local send/receive timing with the correct queued phrase', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const onMessage = vi.fn()
    const socket = new TranslationSocket({ onMessage, onClose: vi.fn(), onDrop: vi.fn() })
    const connected = socket.connect({ source_language: 'auto', target_language: 'fr', save_history: false })
    const transport = FakeWebSocket.instance
    transport.open()
    transport.receive({ type: 'ready', target_language: 'fr', source_language: null, audio_format: 'wav' })
    await connected
    const clock = vi.spyOn(performance, 'now')
    clock.mockReturnValue(100)
    socket.sendAudio(new ArrayBuffer(44), { speechEndAtMs: 40, captureDurationMs: 1000 })
    socket.sendAudio(new ArrayBuffer(46), { speechEndAtMs: 80, captureDurationMs: 900 })
    clock.mockReturnValue(220)
    transport.receive({ type: 'result', chunk_id: 1, original: 'One', translated: 'Un', target_language: 'fr', detected_language: 'en', processing_time_ms: 100 })
    expect(onMessage).toHaveBeenLastCalledWith(expect.objectContaining({ chunk_id: 1 }), {
      submittedAtMs: 100, receivedAtMs: 220, capture: { speechEndAtMs: 40, captureDurationMs: 1000 },
    })
    clock.mockReturnValue(310)
    transport.receive({ type: 'result', chunk_id: 2, original: 'Two', translated: 'Deux', target_language: 'fr', detected_language: 'en', processing_time_ms: 80 })
    expect(onMessage).toHaveBeenLastCalledWith(expect.objectContaining({ chunk_id: 2 }), {
      submittedAtMs: 220, receivedAtMs: 310, capture: { speechEndAtMs: 80, captureDurationMs: 900 },
    })
    clock.mockRestore()
    socket.close()
  })

  it('requires ready and surfaces a failed handshake', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const socket = new TranslationSocket({ onMessage: vi.fn(), onClose: vi.fn(), onDrop: vi.fn() })
    const connected = socket.connect({ source_language: 'en', target_language: 'fr', save_history: true, session_id: 'session-id' })
    FakeWebSocket.instance.open()
    expect(JSON.parse(FakeWebSocket.instance.sent[0] as string).session_id).toBe('session-id')
    FakeWebSocket.instance.receive({ type: 'error', code: 'history_disabled', message: 'History saving is disabled', recoverable: true })
    await expect(connected).rejects.toThrow('History saving is disabled')
  })

  it('explains an authentication rejection before the socket is ready', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const socket = new TranslationSocket({ onMessage: vi.fn(), onClose: vi.fn(), onDrop: vi.fn() })
    const connected = socket.connect({ source_language: 'auto', target_language: 'hi', save_history: false })
    FakeWebSocket.instance.onclose?.({ code: 1008 })
    await expect(connected).rejects.toThrow('Sign in again')
  })

  it('sends request IDs and keeps a bounded FIFO phrase queue', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const onDrop = vi.fn()
    const onClose = vi.fn()
    const socket = new TranslationSocket({ onMessage: vi.fn(), onClose, onDrop })
    const connected = socket.connect({ source_language: 'en', target_language: 'fr', save_history: true, session_id: 'session-id' })
    const transport = FakeWebSocket.instance
    transport.open()
    transport.receive({ type: 'ready', target_language: 'fr', source_language: 'en', audio_format: 'wav' })
    await connected
    expect(socket.sendAudio(new ArrayBuffer(44))).toBe(true)
    expect(socket.sendAudio(new ArrayBuffer(46))).toBe(true)
    expect(socket.sendAudio(new ArrayBuffer(48))).toBe(true)
    expect(socket.sendAudio(new ArrayBuffer(50))).toBe(true)
    expect(socket.sendAudio(new ArrayBuffer(52))).toBe(false)
    expect(JSON.parse(transport.sent[1] as string)).toMatchObject({ type: 'chunk', request_id: expect.any(String) })
    expect(onDrop).toHaveBeenCalledOnce()
    transport.receive({ type: 'result', chunk_id: 1, original: 'Hello', translated: 'Bonjour', detected_language: 'en', target_language: 'fr', processing_time_ms: 10 })
    expect((transport.sent[4] as ArrayBuffer).byteLength).toBe(46)
    transport.receive({ type: 'result', chunk_id: 2, original: 'Next', translated: 'Suivant', detected_language: 'en', target_language: 'fr', processing_time_ms: 10 })
    expect((transport.sent[6] as ArrayBuffer).byteLength).toBe(48)
    transport.close()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('counts unsent queued phrases on disconnect without replaying them', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const onDrop = vi.fn()
    const socket = new TranslationSocket({ onMessage: vi.fn(), onClose: vi.fn(), onDrop })
    const connected = socket.connect({ source_language: 'en', target_language: 'hi', save_history: false })
    const transport = FakeWebSocket.instance
    transport.open()
    transport.receive({ type: 'ready', target_language: 'hi', source_language: 'en', audio_format: 'wav' })
    await connected
    socket.sendAudio(new ArrayBuffer(44))
    socket.sendAudio(new ArrayBuffer(46))
    socket.sendAudio(new ArrayBuffer(48))
    transport.close()
    expect(onDrop).toHaveBeenCalledTimes(2)
    expect(socket.queueDepth()).toBe(0)
  })

  it('rejects a phrase when browser transport buffering is already excessive', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const onDrop = vi.fn()
    const socket = new TranslationSocket({ onMessage: vi.fn(), onClose: vi.fn(), onDrop })
    const connected = socket.connect({ source_language: 'en', target_language: 'mr', save_history: false })
    const transport = FakeWebSocket.instance
    transport.open()
    transport.receive({ type: 'ready', target_language: 'mr', source_language: 'en', audio_format: 'wav' })
    await connected
    transport.bufferedAmount = 2_000_001
    expect(socket.sendAudio(new ArrayBuffer(44))).toBe(false)
    expect(onDrop).toHaveBeenCalledOnce()
    expect(socket.queueDepth()).toBe(0)
    expect(transport.sent).toHaveLength(1)
    socket.close()
  })
})
