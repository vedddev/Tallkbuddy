import { advancedLatencyStats, type PhraseTimingRecord } from './latency'
import packageInfo from '../../package.json'

export interface DiagnosticCounters {
  source: 'microphone' | 'meeting'
  capture: string
  connection: string
  sampleRate: number | null
  capturedPhrases: number
  acceptedPhrases: number
  droppedPhrases: number
  droppedSamples: number
  bufferOverflows: number
  audioBlocks: number
  pendingAudioBlocks: number
  speechStarted: number
  speechEnded: number
  sourceDisconnects: number
  websocketDisconnects: number
  reconnectAttempts: number
  reconnectSuccesses: number
  processingErrors: number
  playbackFailures: number
  queueDepth: number
  playbackQueueDepth: number
  microphoneMuted: boolean
  feedbackSuppression: boolean
  speechProvider: 'azure' | 'browser' | 'captions'
  meetingSummaryRequests: number
  meetingQuestionRequests: number
  lastSummaryMs: number | null
  lastQuestionMs: number | null
  firstInterimMs: number | null
  sessionDurationMs: number | null
  connectionDurationMs: number | null
  recentErrors: Array<'provider' | 'authentication' | 'audio' | 'network' | 'playback'>
}

/** Fixed whitelist: no phrases, transcripts, device IDs, cookies, or environment values. */
export function diagnosticReport(records: PhraseTimingRecord[], counters: DiagnosticCounters, now = new Date()) {
  return {
    application: 'TalkBuddy', version: packageInfo.version,
    generatedAt: now.toISOString(), scope: 'browser_session',
    browser: {
      audioWorklet: typeof AudioWorkletNode !== 'undefined',
      microphoneCapture: Boolean(navigator.mediaDevices?.getUserMedia),
      tabCapture: Boolean(navigator.mediaDevices?.getDisplayMedia),
      speechSynthesis: typeof window.speechSynthesis !== 'undefined',
    },
    source: counters.source,
    sessionDurationMs: counters.sessionDurationMs,
    connectionDurationMs: counters.connectionDurationMs,
    status: { capture: counters.capture, connection: counters.connection },
    sampleRate: counters.sampleRate,
    latency: {
      caption: advancedLatencyStats(records, 'captionMs'),
      playback: advancedLatencyStats(records, 'totalMs'),
      stt: advancedLatencyStats(records, 'sttMs'),
      translation: advancedLatencyStats(records, 'translationMs'),
      tts: advancedLatencyStats(records, 'ttsMs'),
      websocketRoundTrip: advancedLatencyStats(records, 'roundTripMs'),
      playbackQueue: advancedLatencyStats(records, 'queueWaitMs'),
      firstInterimMs: counters.firstInterimMs,
    },
    audio: {
      capturedPhrases: counters.capturedPhrases, acceptedPhrases: counters.acceptedPhrases,
      droppedPhrases: counters.droppedPhrases, droppedSamples: counters.droppedSamples,
      bufferOverflows: counters.bufferOverflows, microphoneMuted: counters.microphoneMuted,
      feedbackSuppression: counters.feedbackSuppression, audioBlocks: counters.audioBlocks,
      pendingAudioBlocks: counters.pendingAudioBlocks, speechStarted: counters.speechStarted,
      speechEnded: counters.speechEnded, sourceDisconnects: counters.sourceDisconnects,
    },
    websocket: {
      disconnects: counters.websocketDisconnects, reconnectAttempts: counters.reconnectAttempts,
      reconnectSuccesses: counters.reconnectSuccesses, queueDepth: counters.queueDepth,
    },
    playback: { provider: counters.speechProvider, queueDepth: counters.playbackQueueDepth, failures: counters.playbackFailures },
    providerUsage: {
      completedPhrases: counters.acceptedPhrases, exactTokenUsage: null,
      note: 'Browser session counters; server-side provider usage is private and process-local.',
    },
    meetingIntelligence: { summaryRequests: counters.meetingSummaryRequests, questionRequests: counters.meetingQuestionRequests,
      lastSummaryMs: counters.lastSummaryMs, lastQuestionMs: counters.lastQuestionMs },
    errors: { processing: counters.processingErrors, playback: counters.playbackFailures,
      recentCategories: counters.recentErrors.slice(-10) },
  }
}

export function diagnosticReportText(report: ReturnType<typeof diagnosticReport>): string {
  return [
    `TalkBuddy diagnostics (${report.generatedAt})`,
    `Scope: ${report.scope}; source: ${report.source}`,
    `Capture: ${report.status.capture}; connection: ${report.status.connection}`,
    `Caption latency: ${JSON.stringify(report.latency.caption)}`,
    `Playback latency: ${JSON.stringify(report.latency.playback)}`,
    `STT latency (server): ${JSON.stringify(report.latency.stt)}`,
    `Translation latency (server): ${JSON.stringify(report.latency.translation)}`,
    `TTS latency (server): ${JSON.stringify(report.latency.tts)}`,
    `WebSocket round trip (browser): ${JSON.stringify(report.latency.websocketRoundTrip)}`,
    `Playback queue (browser): ${JSON.stringify(report.latency.playbackQueue)}`,
    `Audio: ${JSON.stringify(report.audio)}`,
    `WebSocket: ${JSON.stringify(report.websocket)}`,
    `Playback: ${JSON.stringify(report.playback)}`,
    `Provider usage: ${JSON.stringify(report.providerUsage)}`,
    `Meeting intelligence: ${JSON.stringify(report.meetingIntelligence)}`,
    `Errors: ${JSON.stringify(report.errors)}`,
  ].join('\n') + '\n'
}
