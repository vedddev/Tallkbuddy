import { captureWorkletCode, encodePcmWav, unpackAudioBlock } from './audio'
import type { CaptureTiming } from './latency'

const OUTPUT_RATE = 16_000
const MAX_WAV_BYTES = 1_000_000
const MAX_INTERIM_WAV_BYTES = 256_000
const MAX_INTERIM_SNAPSHOTS = 4

export interface VadOptions {
  onsetMs: number
  minimumSpeechMs: number
  endingSilenceMs: number
  maximumPhraseMs: number
  prerollMs: number
  trailingPaddingMs: number
}

export const DEFAULT_VAD_OPTIONS: Readonly<VadOptions> = Object.freeze({
  onsetMs: 120, minimumSpeechMs: 600, endingSilenceMs: 700,
  maximumPhraseMs: 10_000, prerollMs: 250, trailingPaddingMs: 150,
})

function vadOptions(overrides: Partial<VadOptions>): VadOptions {
  const options = { ...DEFAULT_VAD_OPTIONS, ...overrides }
  if (options.onsetMs < 40 || options.onsetMs > 500 || options.minimumSpeechMs < 250 || options.minimumSpeechMs > 2_000 ||
      options.endingSilenceMs < 300 || options.endingSilenceMs > 2_000 || options.maximumPhraseMs < 2_000 || options.maximumPhraseMs > 20_000 ||
      options.prerollMs < 0 || options.prerollMs > 500 || options.trailingPaddingMs < 0 || options.trailingPaddingMs > 300 ||
      Object.values(options).some((value) => !Number.isFinite(value))) throw new Error('Invalid VAD configuration')
  return options
}

export class PhraseSegmenter {
  private preroll: Float32Array[] = []
  private prerollSamples = 0
  private segment: Float32Array[] = []
  private segmentSamples = 0
  private voicedSamples = 0
  private candidateSamples = 0
  private trailingSilence = 0
  private noiseFloor = 0.002
  private active = false
  private speechStartAtMs: number | null = null
  private lastBlockCapturedAtMs: number | null = null
  private activePhraseId: string | null = null
  private interimRevision = 0
  private lastInterimSamples = 0
  private options: VadOptions

  constructor(
    private sampleRate: number,
    private onPhrase: (samples: Float32Array, timing: CaptureTiming) => void,
    _onDrop: () => void = () => undefined,
    options: Partial<VadOptions> = {},
    private onInterim?: (samples: Float32Array, phraseId: string, revision: number, speechStartAtMs?: number | null) => boolean,
    private interimIntervalMs = 1800,
  ) {
    this.options = vadOptions(options)
    if (!Number.isFinite(interimIntervalMs) || interimIntervalMs < 1500 || interimIntervalMs > 5000) throw new Error('Invalid interim interval')
  }

  push(block: Float32Array, capturedAtMs = performance.now()): void {
    if (!block.length) return
    this.lastBlockCapturedAtMs = capturedAtMs
    let sum = 0
    for (const sample of block) sum += sample * sample
    const rms = Math.sqrt(sum / block.length)
    const voiced = rms >= Math.max(0.012, this.noiseFloor * 2.8)
    if (!voiced) this.noiseFloor = Math.min(0.02, this.noiseFloor * 0.995 + rms * 0.005)

    if (!this.active) {
      this.preroll.push(block.slice())
      this.prerollSamples += block.length
      const maxPreroll = Math.floor(this.sampleRate * this.options.prerollMs / 1000)
      while (this.prerollSamples > maxPreroll && this.preroll.length > 1) {
        this.prerollSamples -= this.preroll.shift()!.length
      }
      this.candidateSamples = voiced ? this.candidateSamples + block.length : 0
      if (this.candidateSamples < this.sampleRate * this.options.onsetMs / 1000) return
      this.active = true
      this.activePhraseId = crypto.randomUUID()
      this.speechStartAtMs = capturedAtMs - this.candidateSamples / this.sampleRate * 1000
      this.segment = this.preroll
      this.segmentSamples = this.prerollSamples
      this.voicedSamples = this.candidateSamples
      this.preroll = []
      this.prerollSamples = 0
      this.trailingSilence = 0
      return
    }

    this.segment.push(block.slice())
    this.segmentSamples += block.length
    if (voiced) {
      this.voicedSamples += block.length
      this.trailingSilence = 0
    } else {
      this.trailingSilence += block.length
    }
    if (voiced && this.onInterim && this.activePhraseId && this.interimRevision < MAX_INTERIM_SNAPSHOTS &&
        this.segmentSamples / this.sampleRate * 1000 >= (this.interimRevision + 1) * this.interimIntervalMs &&
        this.segmentSamples - this.lastInterimSamples >= this.sampleRate * this.interimIntervalMs / 1000 &&
        this.segmentSamples <= this.sampleRate * 8) {
      const snapshot = new Float32Array(this.segmentSamples)
      let offset = 0
      for (const part of this.segment) { snapshot.set(part, offset); offset += part.length }
      this.lastInterimSamples = this.segmentSamples
      if (this.onInterim(snapshot, this.activePhraseId, this.interimRevision + 1, this.speechStartAtMs)) this.interimRevision += 1
    }
    if (this.trailingSilence >= this.sampleRate * this.options.endingSilenceMs / 1000) {
      this.finish()
    } else if (this.segmentSamples >= this.sampleRate * this.options.maximumPhraseMs * 0.8 / 1000 &&
               this.trailingSilence >= this.sampleRate * 0.18) {
      // A short pause near the cap is a better boundary than a forced split.
      this.finish()
    } else if (this.segmentSamples >= this.sampleRate * this.options.maximumPhraseMs / 1000) {
      // Keep every sample and continue immediately; no new onset or audio overlap.
      this.finish(true)
    }
  }

  reset(): void {
    this.preroll = []
    this.prerollSamples = 0
    this.segment = []
    this.segmentSamples = 0
    this.voicedSamples = 0
    this.candidateSamples = 0
    this.trailingSilence = 0
    this.active = false
    this.speechStartAtMs = null
    this.lastBlockCapturedAtMs = null
    this.activePhraseId = null
    this.interimRevision = 0
    this.lastInterimSamples = 0
  }

  hasActivePhrase(): boolean { return this.active }

  private finish(continueActive = false): void {
    if (this.voicedSamples < this.sampleRate * this.options.minimumSpeechMs / 1000) { this.reset(); return }
    // The phrase boundary is detected after trailing silence. Estimate the
    // speech end on this browser's monotonic clock without changing VAD.
    const speechEndAtMs = (this.lastBlockCapturedAtMs ?? performance.now()) - this.trailingSilence / this.sampleRate * 1000
    const keep = Math.min(this.segmentSamples, this.segmentSamples - this.trailingSilence + Math.floor(this.sampleRate * this.options.trailingPaddingMs / 1000))
    const speechStartAtMs = this.speechStartAtMs
    const phraseId = this.activePhraseId
    const joined = new Float32Array(keep)
    let cursor = 0
    for (const block of this.segment) {
      const take = Math.min(block.length, keep - cursor)
      if (take <= 0) break
      joined.set(block.subarray(0, take), cursor)
      cursor += take
    }
    this.reset()
    this.onPhrase(joined, { speechEndAtMs, speechStartAtMs, captureDurationMs: joined.length / this.sampleRate * 1000, phraseId: phraseId ?? undefined })
    if (continueActive) {
      this.active = true
      this.activePhraseId = crypto.randomUUID()
      this.speechStartAtMs = speechEndAtMs
    }
  }
}

export interface MeetingCapture {
  sampleRate?: number
  pause: () => void
  resume: () => void
  stop: () => Promise<void>
  setOriginalMuted: (muted: boolean) => Promise<boolean>
  originalMuteSupported: boolean
  /** Mutes only microphone input; never changes the selected device or tab audio. */
  setInputMuted?: (muted: boolean) => void
}

export async function startMeetingCapture(
  onChunk: (wav: ArrayBuffer, timing: CaptureTiming) => void,
  onEnded: () => void,
  onDrop: () => void,
  muteOriginal: boolean,
  onActivity?: (level: number) => void,
  onDroppedSamples?: (count: number, discardedPhrase: boolean, overflowEvents: number) => void,
  onInterim?: (wav: ArrayBuffer, phraseId: string, revision: number, speechStartAtMs?: number | null) => boolean,
  onAudioDiagnostics?: (event: { blocks: number; pendingBlocks: number; speechStarted: number; speechEnded: number }) => void,
): Promise<MeetingCapture> {
  return startPhraseCapture('meeting', onChunk, onEnded, onDrop, muteOriginal, onActivity, undefined, onDroppedSamples, onInterim, onAudioDiagnostics)
}

export async function startMicrophoneCapture(
  onChunk: (wav: ArrayBuffer, timing: CaptureTiming) => void,
  onEnded: () => void,
  onDrop: () => void,
  deviceId?: string,
  onActivity?: (level: number) => void,
  onDroppedSamples?: (count: number, discardedPhrase: boolean, overflowEvents: number) => void,
  onInterim?: (wav: ArrayBuffer, phraseId: string, revision: number, speechStartAtMs?: number | null) => boolean,
  onAudioDiagnostics?: (event: { blocks: number; pendingBlocks: number; speechStarted: number; speechEnded: number }) => void,
): Promise<MeetingCapture> {
  return startPhraseCapture('microphone', onChunk, onEnded, onDrop, false, onActivity, deviceId, onDroppedSamples, onInterim, onAudioDiagnostics)
}

async function startPhraseCapture(
  mode: 'meeting' | 'microphone',
  onChunk: (wav: ArrayBuffer, timing: CaptureTiming) => void,
  onEnded: () => void,
  onDrop: () => void,
  muteOriginal: boolean,
  onActivity?: (level: number) => void,
  deviceId?: string,
  onDroppedSamples?: (count: number, discardedPhrase: boolean, overflowEvents: number) => void,
  onInterim?: (wav: ArrayBuffer, phraseId: string, revision: number, speechStartAtMs?: number | null) => boolean,
  onAudioDiagnostics?: (event: { blocks: number; pendingBlocks: number; speechStarted: number; speechEnded: number }) => void,
): Promise<MeetingCapture> {
  if (mode === 'meeting' && !navigator.mediaDevices?.getDisplayMedia) throw new Error('Tab audio capture is unavailable in this browser or context.')
  if (mode === 'microphone' && !navigator.mediaDevices?.getUserMedia) throw new Error('Microphone capture is unavailable in this browser or context.')
  // Permission is requested from the Start/Share click, before network requests.
  let stream: MediaStream
  try {
    stream = mode === 'meeting' ? await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'browser' },
      audio: { suppressLocalAudioPlayback: muteOriginal },
      selfBrowserSurface: 'exclude',
    } as DisplayMediaStreamOptions) : await navigator.mediaDevices.getUserMedia({
      audio: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    })
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'NotAllowedError') throw new Error(mode === 'meeting' ? 'Tab sharing was denied. Choose the meeting tab and allow audio sharing.' : 'Microphone access was denied. Allow microphone access in browser site settings and try again.')
    if (mode === 'microphone' && cause instanceof DOMException && cause.name === 'NotFoundError') throw new Error(deviceId ? 'The selected microphone is unavailable. Choose another input device.' : 'No microphone is available. Connect one and try again.')
    if (mode === 'microphone' && cause instanceof DOMException && cause.name === 'NotReadableError') throw new Error('The microphone could not be opened. Check device connections and other applications.')
    throw cause
  }
  let context: AudioContext | null = null
  let moduleUrl: string | null = null
  let source: MediaStreamAudioSourceNode | null = null
  let node: AudioWorkletNode | null = null
  let stopped = false
  let paused = true
  let inputMuted = false
  let lastActivityAt = -Infinity
  let captureStartedAtMs: number | null = null
  let blockCount = 0
  let speechStarted = 0
  let speechEnded = 0
  let lastDiagnosticsAt = -Infinity
  const cleanup = async () => {
    if (stopped) return
    stopped = true
    onActivity?.(0)
    if (node) { node.port.onmessage = null; node.disconnect() }
    source?.disconnect()
    stream.getTracks().forEach((track) => { track.onended = null; track.stop() })
    if (context && context.state !== 'closed') await context.close()
    if (moduleUrl) URL.revokeObjectURL(moduleUrl)
  }
  try {
    const audioTrack = stream.getAudioTracks()[0]
    if (!audioTrack) throw new Error(mode === 'meeting' ? 'No tab audio was shared. Select a browser tab and enable Share tab audio.' : 'The selected microphone has no audio track.')
    const displaySurface = stream.getVideoTracks()[0]?.getSettings?.().displaySurface
    if (mode === 'meeting' && displaySurface && displaySurface !== 'browser') throw new Error('Select the meeting browser tab, not a screen or window.')
    context = new AudioContext()
    if (!context.audioWorklet) throw new Error('This browser does not support AudioWorklet capture.')
    const segmenter = new PhraseSegmenter(context.sampleRate, (samples, timing) => {
      const encodingStartedAtMs = performance.now()
      const wav = encodePcmWav(samples, context!.sampleRate, OUTPUT_RATE)
      if (wav.byteLength <= MAX_WAV_BYTES) onChunk(wav, {
        ...timing, captureStartedAtMs, encodingMs: Math.max(0, performance.now() - encodingStartedAtMs),
        phraseEncodedAtMs: performance.now(), phraseId: timing.phraseId ?? crypto.randomUUID(),
      })
      else onDrop()
    }, onDrop, {}, onInterim ? (samples, phraseId, revision, speechStartAtMs) => {
      const wav = encodePcmWav(samples, context!.sampleRate, OUTPUT_RATE)
      return wav.byteLength <= MAX_INTERIM_WAV_BYTES && onInterim(wav, phraseId, revision, speechStartAtMs)
    } : undefined, Math.max(1500, Math.min(5000, Number(import.meta.env.VITE_INTERIM_INTERVAL_MS) || 1800)))
    moduleUrl = URL.createObjectURL(new Blob([captureWorkletCode], { type: 'text/javascript' }))
    await context.audioWorklet.addModule(moduleUrl)
    source = context.createMediaStreamSource(stream)
    node = new AudioWorkletNode(context, 'talkbuddy-capture')
    node.port.onmessage = (event: MessageEvent<unknown>) => {
      if (stopped) return
      const block = unpackAudioBlock(event.data)
      node?.port.postMessage?.('ack')
      if (block?.droppedSamples) {
        const discardedPhrase = segmenter.hasActivePhrase()
        segmenter.reset()
        onDroppedSamples?.(block.droppedSamples, discardedPhrase, block.overflowEvents ?? 0)
      }
      if (!paused && !inputMuted && block?.samples.length) {
        blockCount++
        const activeBefore = segmenter.hasActivePhrase()
        const audioTime = block.capturedAtAudioTime
        const now = performance.now()
        const capturedAtMs = audioTime !== undefined && Number.isFinite(context!.currentTime)
          ? now - Math.max(0, (context!.currentTime - audioTime) * 1000)
          : now
        segmenter.push(block.samples, capturedAtMs)
        const activeAfter = segmenter.hasActivePhrase()
        if (!activeBefore && activeAfter) speechStarted++
        if (activeBefore && !activeAfter) speechEnded++
        if (onAudioDiagnostics && now - lastDiagnosticsAt >= 1000) {
          onAudioDiagnostics({ blocks: blockCount, pendingBlocks: block.pendingBlocks ?? 0, speechStarted, speechEnded })
          lastDiagnosticsAt = now
        }
        if (onActivity && now - lastActivityAt >= 100) {
          let sum = 0
          for (const sample of block.samples) sum += sample * sample
          onActivity(Math.min(1, Math.sqrt(sum / Math.max(1, block.samples.length)) * 6))
          lastActivityAt = now
        }
      }
    }
    source.connect(node)
    node.connect(context.destination)
    for (const track of stream.getTracks()) track.onended = () => { void cleanup(); onEnded() }
    await context.resume()
    const supported = mode === 'meeting' && Boolean((navigator.mediaDevices.getSupportedConstraints?.() as MediaTrackSupportedConstraints & { suppressLocalAudioPlayback?: boolean } | undefined)?.suppressLocalAudioPlayback)
    return {
      sampleRate: context.sampleRate,
      originalMuteSupported: supported,
      pause: () => { paused = true; segmenter.reset(); onActivity?.(0) },
      resume: () => { if (!stopped) { if (captureStartedAtMs === null) captureStartedAtMs = performance.now(); paused = false } },
      stop: cleanup,
      setInputMuted: (muted) => {
        if (mode !== 'microphone' || stopped) return
        if (inputMuted === muted) return
        inputMuted = muted
        audioTrack.enabled = !muted
        segmenter.reset()
        onActivity?.(0)
      },
      setOriginalMuted: async (muted) => {
        if (!supported || stopped) return false
        try {
          await audioTrack.applyConstraints({ suppressLocalAudioPlayback: muted } as MediaTrackConstraints)
          return (audioTrack.getSettings() as MediaTrackSettings & { suppressLocalAudioPlayback?: boolean }).suppressLocalAudioPlayback === muted
        } catch { return false }
      },
    }
  } catch (cause) {
    await cleanup()
    if (cause instanceof DOMException && cause.name === 'NotAllowedError') throw new Error(mode === 'meeting' ? 'Tab sharing was denied. Choose the meeting tab and allow audio sharing.' : 'Microphone access was denied. Allow microphone access in browser site settings and try again.')
    throw cause
  }
}
