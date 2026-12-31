import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { api, ApiError } from '../lib/api'
import { isGatewayStatus, waitForServer } from '../lib/serverWake'
import type { User } from '../lib/types'

interface AuthState {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string, invitationCode?: string) => Promise<void>
  resetPassword: (token: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)
let pendingSessionProbe: Promise<User> | null = null

/** A waking server can first reply with gateway errors. Those say nothing about the session, so ask again for a while. */
async function probeSession(): Promise<User> {
  const giveUpAt = Date.now() + 90_000
  const done = waitForServer()
  try {
    for (;;) {
      try { return await api.me() }
      catch (error) {
        if (!(error instanceof ApiError && isGatewayStatus(error.status)) || Date.now() > giveUpAt) throw error
        await new Promise((resolve) => setTimeout(resolve, 3_000))
      }
    }
  } finally { done(false) }
}

function checkExistingSession(): Promise<User> {
  if (!pendingSessionProbe) {
    const probe = probeSession()
    pendingSessionProbe = probe
    // React StrictMode remounts effects in development. Share only the pending
    // request; a later mount must revalidate the cookie with the backend.
    void probe.then(
      () => { if (pendingSessionProbe === probe) pendingSessionProbe = null },
      () => { if (pendingSessionProbe === probe) pendingSessionProbe = null },
    )
  }
  return pendingSessionProbe
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const authActionVersion = useRef(0)

  useEffect(() => {
    let mounted = true
    const version = authActionVersion.current
    checkExistingSession().then((current) => { if (mounted && authActionVersion.current === version) setUser(current) }).catch((error: unknown) => {
      if (mounted && !(error instanceof ApiError && error.status === 401)) console.warn('Session check failed')
    }).finally(() => { if (mounted) setLoading(false) })
    return () => { mounted = false }
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const version = ++authActionVersion.current
    const current = await api.login(email, password)
    if (version === authActionVersion.current) setUser(current)
  }, [])
  const register = useCallback(async (name: string, email: string, password: string, invitationCode?: string) => { await api.register(name, email, password, invitationCode) }, [])
  // The server signs the account out everywhere, so this browser forgets it too.
  const resetPassword = useCallback(async (token: string, password: string) => { await api.resetPassword(token, password); ++authActionVersion.current; setUser(null) }, [])
  const logout = useCallback(async () => { ++authActionVersion.current; await api.logout(); setUser(null) }, [])

  return <AuthContext.Provider value={{ user, loading, login, register, resetPassword, logout }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('AuthProvider is required')
  return value
}
