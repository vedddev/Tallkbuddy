import { apiLanguages, type ApiLanguage } from './languageRegistry'

export type Language = ApiLanguage
export type SourceLanguage = Language | 'auto'

export const languages: { code: Language; name: string; native: string; speech: string }[] =
  apiLanguages.map((entry) => ({ code: entry.code, name: entry.name, native: entry.native, speech: entry.speech_tag }))

export interface User {
  id: string
  name: string
  email: string
  is_active: boolean
  email_verified: boolean
  created_at: string
}

export interface Preferences {
  source_language: SourceLanguage
  target_language: Language
  speech_rate: number
  save_history_enabled: boolean
}

export interface TranslationSession {
  id: string
  title: string | null
  source_language: SourceLanguage
  target_language: Language
  started_at: string
  ended_at: string | null
}

export interface TranslationMessage {
  id: string
  original_text: string
  translated_text: string
  detected_language: Language | null
  created_at: string
}

export interface Page<T> {
  total: number
  limit: number
  offset: number
  items: T[]
}

export interface SessionDetail {
  session: TranslationSession
  messages: Page<TranslationMessage>
}

export interface GlossaryEntry {
  id: string
  source_term: string
  preferred_translation: string
  source_language: Language | null
  target_language: Language | null
  case_sensitive: boolean
  created_at: string
  updated_at: string
}

export type SocketMessage =
  | { type: 'ready'; target_language: Language; source_language: Language | null; audio_format: 'wav'; interim_captions?: boolean }
  | { type: 'pong' }
  | { type: 'interim_caption'; phrase_id: string; revision: number; text: string; is_final: false; detected_language?: string | null }
  | { type: 'interim_error'; phrase_id: string; revision: number; code: string; message: string }
  | { type: 'processing'; chunk_id: number }
  | {
      type: 'result'; chunk_id: number; original: string; translated: string
      detected_language: string | null; language_detection_source?: 'stt' | 'unknown'
      target_language: Language; processing_time_ms: number
      transcription_time_ms?: number; translation_time_ms?: number
      saved?: boolean; message_id?: string
    }
  | { type: 'error'; code: string; message: string; recoverable: boolean; chunk_id?: number; original?: string; detected_language?: string | null; language_detection_source?: 'stt' | 'unknown' }
  | { type: 'speech_audio'; chunk_id: number; audio_format: 'wav'; audio_base64: string; preparation_time_ms?: number }
  | { type: 'speech_error'; chunk_id: number; code: string; message: string }
