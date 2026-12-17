import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useAuth } from './AuthContext'
import type { TranscriptEntry, TranscriptSession } from '../lib/transcriptExport'
import type { diagnosticReport } from '../lib/diagnosticReport'

export interface TemporaryTranscript { session: TranscriptSession; entries: TranscriptEntry[]; truncated: number }
type DiagnosticSnapshot = ReturnType<typeof diagnosticReport>
interface FeatureMemory {
  transcript: TemporaryTranscript | null
  transfer: (value: TemporaryTranscript) => void
  clearTranscript: () => void
  saveDiagnostics: (value: DiagnosticSnapshot) => void
  latestDiagnostics: () => DiagnosticSnapshot | null
  clearDiagnostics: () => void
}
const Context = createContext<FeatureMemory | null>(null)

/** Session-only workspace data. Nothing here is written to browser storage. */
export function FeatureMemoryProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const [transcript, setTranscript] = useState<TemporaryTranscript | null>(null)
  const diagnostics = useRef<DiagnosticSnapshot | null>(null)
  const previousUser = useRef<string | null>(null)
  useEffect(() => {
    if (loading) return
    const next = user?.id ?? null
    if (previousUser.current !== next) { setTranscript(null); diagnostics.current = null }
    previousUser.current = next
  }, [loading, user?.id])
  const transfer = useCallback((value: TemporaryTranscript) => {
    setTranscript({ session: { ...value.session }, entries: value.entries.filter((entry) => entry.sessionId === value.session.id).map((entry) => ({ ...entry })), truncated: value.truncated })
  }, [])
  const clearTranscript = useCallback(() => setTranscript(null), [])
  const saveDiagnostics = useCallback((value: DiagnosticSnapshot) => { diagnostics.current = value }, [])
  const latestDiagnostics = useCallback(() => diagnostics.current, [])
  const clearDiagnostics = useCallback(() => { diagnostics.current = null }, [])
  return <Context.Provider value={{ transcript, transfer, clearTranscript, saveDiagnostics, latestDiagnostics, clearDiagnostics }}>{children}</Context.Provider>
}

export function useFeatureMemory(): FeatureMemory {
  const value = useContext(Context)
  if (!value) throw new Error('FeatureMemoryProvider is required')
  return value
}

/** Public or isolated help views can omit workspace-only diagnostics. */
export function useOptionalFeatureMemory(): FeatureMemory | null {
  return useContext(Context)
}
