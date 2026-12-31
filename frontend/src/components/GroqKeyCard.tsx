import { useEffect, useState, type FormEvent } from 'react'
import { Trash2 } from 'lucide-react'
import { api, type GroqKeyStatus } from '../lib/api'
import { Button, Card, Input, StatusIndicator } from './ui/Primitives'

const problem = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback

/** The server's day starts at midnight UTC. */
const resetTime = () => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date().setUTCHours(24, 0, 0, 0))

/** Lets someone run TalkBuddy on their own Groq account. The key is sent once and never comes back to the browser. */
export function GroqKeyCard() {
  const [status, setStatus] = useState<GroqKeyStatus | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [key, setKey] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api.groqKey().then((value) => { if (active) setStatus(value) }).catch(() => { if (active) setLoadFailed(true) })
    return () => { active = false }
  }, [])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !key.trim()) return
    setBusy('save'); setError('')
    try { setStatus(await api.saveGroqKey(key.trim())); setKey(''); setEditing(false) }
    catch (cause) { setError(problem(cause, 'The key could not be saved. Please retry.')) }
    finally { setBusy(null) }
  }
  const remove = async () => {
    if (busy || !window.confirm('Remove your Groq key? TalkBuddy will use its shared key again.')) return
    setBusy('remove'); setError('')
    try { await api.removeGroqKey(); setStatus(await api.groqKey().catch(() => ({ available: true, last4: null, free_use_percent: null }))) }
    catch (cause) { setError(problem(cause, 'The key could not be removed. Please retry.')) }
    finally { setBusy(null) }
  }

  if (status ? !status.available : !loadFailed) return null
  return <Card id="groq-key" className="p-5"><h2 className="text-sm font-semibold">Your Groq key</h2>
    <p className="mt-1 text-xs leading-5 text-muted">Optional. Use your own Groq account for transcription, translation and meeting summaries. Groq bills any usage to you.</p>
    {status && status.free_use_percent !== null && !status.last4 && <p className="mt-3 text-sm">You've used <strong>{status.free_use_percent}%</strong> of today's free limit. It resets at {resetTime()}. With your own key, this limit doesn't apply.</p>}
    {!status ? <p className="mt-4 text-sm text-muted">Your key status could not be loaded. Reload the page to try again.</p>
      : status.last4 && !editing ? <><div className="mt-5"><StatusIndicator label={`Using your key ending in ${status.last4}`} tone="success" /></div>
        {error && <p role="alert" className="mt-3 text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="mt-4 flex flex-wrap gap-2"><Button type="button" disabled={busy !== null} onClick={() => { setEditing(true); setError('') }}>Replace key</Button><Button type="button" variant="danger" busy={busy === 'remove'} onClick={() => void remove()}><Trash2 size={16} aria-hidden="true" />Remove key</Button></div></>
      : <form className="mt-5 grid gap-4" onSubmit={(event) => void save(event)}>
        <Input label="Groq API key" type="password" autoComplete="off" spellCheck={false} placeholder="gsk_…" value={key} error={error} hint="We check it with Groq, then store it encrypted. It is never shown again." onChange={(event) => { setKey(event.target.value); setError('') }} />
        <div className="flex flex-wrap items-center gap-2"><Button type="submit" variant="primary" busy={busy === 'save'} disabled={!key.trim()}>{busy === 'save' ? 'Checking…' : 'Check and save'}</Button>{editing && <Button type="button" disabled={busy !== null} onClick={() => { setEditing(false); setKey(''); setError('') }}>Cancel</Button>}</div>
        <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer" className="w-fit text-xs font-medium text-accent underline">Get a key from Groq</a>
      </form>}
  </Card>
}
