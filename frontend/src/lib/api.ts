import type { GlossaryEntry, Language, Page, Preferences, SessionDetail, SourceLanguage, TranslationSession, User } from './types'
import { isGatewayStatus, waitForServer } from './serverWake'
import type { MeetingAnswer, MeetingReport, MeetingSnapshot } from './meetingIntelligence'

const configuredBase = import.meta.env.VITE_API_BASE_URL?.trim()
export function resolveApiBase(configured: string | undefined, currentOrigin: string, production: boolean): string {
  const parsed = new URL(configured || currentOrigin, currentOrigin)
  if (production && parsed.origin !== currentOrigin) {
    throw new Error('Production API must use the page origin')
  }
  return parsed.origin
}
export const apiBase = resolveApiBase(configuredBase, window.location.origin, import.meta.env.PROD)

/** `free_use_percent` is the share of today's free limit used; null without a limit or with an own key. */
export type GroqKeyStatus = { available: boolean; last4: string | null; free_use_percent: number | null }

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
    this.name = 'ApiError'
  }
}

export function csrfToken(cookieString: string): string | null {
  const pair = cookieString.split(';').map((part) => part.trim()).find((part) => part.startsWith('talkbuddy_csrf='))
  return pair ? decodeURIComponent(pair.slice('talkbuddy_csrf='.length)) : null
}

/** Writes that work without a session, so there is no CSRF cookie to send. */
const signedOutPaths = new Set(['/api/auth/login', '/api/auth/register', '/api/auth/forgot-password', '/api/auth/reset-password'])

type RequestOptions = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal }

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method || 'GET'
  const headers: Record<string, string> = { ...options.headers }
  if (options.body !== undefined && !(options.body instanceof FormData)) headers['Content-Type'] = 'application/json'
  if (method !== 'GET' && !signedOutPaths.has(path)) {
    const token = csrfToken(document.cookie)
    if (!token) throw new ApiError(403, 'Your security cookie is missing. Sign in again and retry.')
    headers['X-CSRF-Token'] = token
  }
  let response: Response
  const done = waitForServer()
  let answered = false
  try {
    response = await fetch(new URL(path, apiBase), {
      method,
      credentials: 'include',
      headers,
      body: options.body === undefined ? undefined : options.body instanceof FormData ? options.body : JSON.stringify(options.body),
      signal: options.signal,
    })
    answered = !isGatewayStatus(response.status)
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw new ApiError(0, 'Cannot reach TalkBuddy. Check your connection and try again.')
  } finally { done(answered) }
  if (response.status === 204) return undefined as T
  const content = await response.json().catch(() => null) as { detail?: unknown } | null
  if (!response.ok) {
    const detail = content?.detail
    const message = response.status === 403 && detail === 'Untrusted origin'
      ? 'This page address is not approved by TalkBuddy. Open the configured site address and try again.'
      : typeof detail === 'string'
      ? detail
      : Array.isArray(detail)
        ? detail.map((item) => item.msg).filter(Boolean).join('. ')
        : isGatewayStatus(response.status) ? 'TalkBuddy is still waking up. Wait a moment and try again.'
        : response.status === 429 ? 'Too many attempts. Please wait and try again.' : 'Something went wrong. Please try again.'
    throw new ApiError(response.status, message || 'Something went wrong. Please try again.')
  }
  return content as T
}

export const api = {
  desktopAuthorize: (signal?: AbortSignal) => apiRequest<{ code: string; expires_in: number }>('/api/desktop/authorize', { method: 'POST', signal }),
  desktopStatus: (signal?: AbortSignal) => apiRequest<{ available: boolean; state: string; source: 'microphone' | 'system' | null; source_language: SourceLanguage | null; target: Language | null; capture_active: boolean }>('/api/desktop/status', { signal }),
  desktopCommand: (action: 'start' | 'pause' | 'resume' | 'stop' | 'expand', source?: 'microphone' | 'system', target?: string, source_language?: string) =>
    apiRequest<{ accepted: true; command_id: string }>('/api/desktop/request', {
      method: 'POST', body: { action, ...(source ? { source } : {}), ...(target ? { target } : {}), ...(source_language ? { source_language } : {}) },
    }),
  health: () => apiRequest<{ status: 'ok' }>('/api/health'),
  me: () => apiRequest<User>('/api/auth/me'),
  login: (email: string, password: string) => apiRequest<User>('/api/auth/login', { method: 'POST', body: { email, password } }),
  register: (name: string, email: string, password: string, invitation_code?: string) => apiRequest<User>('/api/auth/register', { method: 'POST', body: { name, email, password, ...(invitation_code ? { invitation_code } : {}) } }),
  forgotPassword: (email: string) => apiRequest<{ message: string }>('/api/auth/forgot-password', { method: 'POST', body: { email } }),
  resetPassword: (token: string, password: string) => apiRequest<{ message: string }>('/api/auth/reset-password', { method: 'POST', body: { token, password } }),
  logout: () => apiRequest<{ message: string }>('/api/auth/logout', { method: 'POST' }),
  groqKey: () => apiRequest<GroqKeyStatus>('/api/profile/groq-key'),
  saveGroqKey: (api_key: string) => apiRequest<GroqKeyStatus>('/api/profile/groq-key', { method: 'PUT', body: { api_key } }),
  removeGroqKey: () => apiRequest<void>('/api/profile/groq-key', { method: 'DELETE' }),
  picture: () => apiRequest<{ image: string | null }>('/api/profile/picture'),
  savePicture: (image: string) => apiRequest<void>('/api/profile/picture', { method: 'PUT', body: { image } }),
  removePicture: () => apiRequest<void>('/api/profile/picture', { method: 'DELETE' }),
  preferences: () => apiRequest<Preferences>('/api/preferences'),
  updatePreferences: (updates: Partial<Preferences>) => apiRequest<Preferences>('/api/preferences', { method: 'PATCH', body: updates }),
  glossary: (offset = 0, limit = 50) => apiRequest<Page<GlossaryEntry>>(`/api/glossary?offset=${offset}&limit=${limit}`),
  addGlossary: (entry: Pick<GlossaryEntry, 'source_term' | 'preferred_translation' | 'source_language' | 'target_language' | 'case_sensitive'>) =>
    apiRequest<GlossaryEntry>('/api/glossary', { method: 'POST', body: entry }),
  updateGlossary: (id: string, entry: Pick<GlossaryEntry, 'source_term' | 'preferred_translation' | 'source_language' | 'target_language' | 'case_sensitive'>) =>
    apiRequest<GlossaryEntry>(`/api/glossary/${id}`, { method: 'PATCH', body: entry }),
  deleteGlossary: (id: string) => apiRequest<void>(`/api/glossary/${id}`, { method: 'DELETE' }),
  createSession: (source_language: string, target_language: Language) => apiRequest<TranslationSession>('/api/translation-sessions', { method: 'POST', body: { source_language, target_language } }),
  endSession: (id: string) => apiRequest<TranslationSession>(`/api/translation-sessions/${id}/end`, { method: 'POST' }),
  history: (offset = 0, limit = 20) => apiRequest<Page<TranslationSession>>(`/api/history?offset=${offset}&limit=${limit}&order=newest`),
  session: (id: string, offset = 0, limit = 50) => apiRequest<SessionDetail>(`/api/history/${id}?offset=${offset}&limit=${limit}&order=oldest`),
  deleteSession: (id: string) => apiRequest<void>(`/api/history/${id}`, { method: 'DELETE' }),
  clearHistory: () => apiRequest<{ deleted_sessions: number }>('/api/history', { method: 'DELETE' }),
  translateText: (text: string, target_language: Language, session_id?: string, source_language?: Language) => apiRequest<{
    original_text: string; translated_text: string; target_language: Language; saved?: boolean; message_id?: string
  }>('/api/ai/translate', {
    method: 'POST',
    headers: session_id ? { 'Idempotency-Key': crypto.randomUUID() } : undefined,
    body: { text, target_language, save_history: Boolean(session_id), ...(session_id ? { session_id } : {}), ...(source_language ? { source_language } : {}) },
  }),
  transcribeQuestion: (audio: Blob, signal?: AbortSignal) => {
    const body = new FormData()
    body.append('audio', audio, 'question.wav')
    return apiRequest<{ text: string; detected_language: string | null }>('/api/ai/transcribe', { method: 'POST', body, signal })
  },
  summarizeMeeting: (snapshot: MeetingSnapshot, summary_language: Language, signal?: AbortSignal) =>
    apiRequest<MeetingReport>('/api/meetings/summarize', { method: 'POST', body: { ...snapshot, summary_language }, signal }),
  askMeeting: (snapshot: MeetingSnapshot, question: string, answer_language: Language, signal?: AbortSignal) =>
    apiRequest<MeetingAnswer>('/api/meetings/ask', { method: 'POST', body: { ...snapshot, question, answer_language }, signal }),
}
