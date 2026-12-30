import { useEffect, useState, type FormEvent } from 'react'
import { Trash2 } from 'lucide-react'
import { apiLanguages } from '../lib/languageRegistry'
import { api } from '../lib/api'
import type { GlossaryEntry, Language, Page } from '../lib/types'
import { Button, Card, Dialog, EmptyState, ErrorMessage, Input, LoadingState, Select } from './ui/Primitives'
import { SwitchField } from './ui/Controls'

type FormData = Pick<GlossaryEntry, 'source_term' | 'preferred_translation' | 'source_language' | 'target_language' | 'case_sensitive'>
const blank: FormData = { source_term: '', preferred_translation: '', source_language: null, target_language: null, case_sensitive: false }
const pageSize = 50

export function GlossarySettings({ dialogMode = false }: { dialogMode?: boolean }) {
  const [page, setPage] = useState<Page<GlossaryEntry> | null>(null)
  const [offset, setOffset] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [form, setForm] = useState<FormData>(blank)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [sourceFilter, setSourceFilter] = useState('')
  const [targetFilter, setTargetFilter] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    void api.glossary(offset, pageSize).then((value) => { if (active) setPage(value) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load glossary.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [offset, refresh])

  const update = (change: Partial<FormData>) => setForm((current) => ({ ...current, ...change }))
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    setSaving(true); setError('')
    try {
      if (editingId) await api.updateGlossary(editingId, form)
      else await api.addGlossary(form)
      setEditingId(null); setForm(blank)
      setDialogOpen(false)
      setRefresh((value) => value + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save glossary entry.')
    } finally { setSaving(false) }
  }
  const remove = async (entry: GlossaryEntry) => {
    if (!window.confirm(`Delete glossary term “${entry.source_term}”?`)) return
    setError('')
    try {
      await api.deleteGlossary(entry.id)
      if (editingId === entry.id) { setEditingId(null); setForm(blank) }
      if (page?.items.length === 1 && offset > 0) setOffset(Math.max(0, offset - pageSize))
      else setRefresh((value) => value + 1)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not delete glossary entry.') }
  }
  const edit = (entry: GlossaryEntry) => {
    setEditingId(entry.id)
    setError('')
    setForm({ source_term: entry.source_term, preferred_translation: entry.preferred_translation, source_language: entry.source_language, target_language: entry.target_language, case_sensitive: entry.case_sensitive })
    setDialogOpen(true)
  }
  const visible = page?.items.filter((entry) =>
    `${entry.source_term} ${entry.preferred_translation}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()) &&
    (!sourceFilter || entry.source_language === sourceFilter) && (!targetFilter || entry.target_language === targetFilter),
  ) ?? []

  const formFields = <form onSubmit={(event) => void save(event)} className="mt-5 grid min-w-0 gap-4">
    <div className="grid gap-4 sm:grid-cols-2">
      <Input id="glossary-term" label="Source term" maxLength={160} required value={form.source_term} onChange={(event) => update({ source_term: event.target.value })} />
      <Input id="glossary-translation" label="Preferred translation" maxLength={400} required value={form.preferred_translation} onChange={(event) => update({ preferred_translation: event.target.value })} />
      <Select id="glossary-source" label="Source language" value={form.source_language ?? ''} onChange={(event) => update({ source_language: (event.target.value || null) as Language | null })}>
        <option value="">Any language</option>{apiLanguages.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
      </Select>
      <Select id="glossary-target" label="Target language" value={form.target_language ?? ''} onChange={(event) => update({ target_language: (event.target.value || null) as Language | null })}>
        <option value="">Any language</option>{apiLanguages.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
      </Select>
    </div>
    <SwitchField label="Match case exactly" checked={form.case_sensitive} onChange={(checked) => update({ case_sensitive: checked })} />
    <div className="flex flex-wrap gap-2"><Button type="submit" variant="primary" busy={saving}>{editingId ? 'Save term' : 'Add term'}</Button>{editingId && !dialogMode && <Button type="button" onClick={() => { setEditingId(null); setForm(blank) }}>Cancel edit</Button>}</div>
    {error && dialogMode && <ErrorMessage message={error} />}
  </form>

  return <Card className="min-w-0 p-5">
    <h2 className="text-sm font-semibold">Custom glossary</h2>
    <p className="mt-1 text-xs leading-5 text-muted">Keep names and technical terms consistent. Changes to a live meeting take effect when you reconnect.</p>
    {dialogMode ? <><Button type="button" variant="primary" className="mt-4" onClick={() => { setEditingId(null); setForm(blank); setError(''); setDialogOpen(true) }}>Add terminology</Button><Dialog open={dialogOpen} title={editingId ? 'Edit terminology' : 'Add terminology'} onClose={() => { setDialogOpen(false); setEditingId(null); setForm(blank); setError('') }}>{formFields}</Dialog></> : formFields}
    {error && !dialogMode && <div className="mt-4"><ErrorMessage message={error} /></div>}
    <div className="mt-6 grid gap-3 sm:grid-cols-3"><Input id="glossary-search" label="Search loaded terms" value={search} onChange={(event) => setSearch(event.target.value)} hint="Filters apply to the current page." /><Select id="glossary-source-filter" label="Filter source" value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)}><option value="">Any source</option>{apiLanguages.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</Select><Select id="glossary-target-filter" label="Filter target" value={targetFilter} onChange={(event) => setTargetFilter(event.target.value)}><option value="">Any target</option>{apiLanguages.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</Select></div>
    {loading ? <LoadingState label="Loading glossary…" /> : visible.length === 0 ? <EmptyState title={search || sourceFilter || targetFilter ? 'No matching terms' : 'No glossary terms yet'} description={search || sourceFilter || targetFilter ? 'Try another filter on this page.' : 'Add a term to guide future translations.'} /> : dialogMode ?
      <div className="mt-4 max-w-full overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm" aria-label="Glossary terminology"><thead className="border-b border-line text-xs text-muted"><tr><th scope="col" className="px-3 py-3 font-medium">Source term</th><th scope="col" className="px-3 py-3 font-medium">Preferred translation</th><th scope="col" className="px-3 py-3 font-medium">Languages</th><th scope="col" className="px-3 py-3 font-medium">Match</th><th scope="col" className="px-3 py-3 font-medium">Actions</th></tr></thead><tbody className="divide-y divide-line">{visible.map((entry) => <tr key={entry.id}><td className="max-w-[200px] break-words px-3 py-3 font-medium">{entry.source_term}</td><td className="max-w-[240px] break-words px-3 py-3">{entry.preferred_translation}</td><td className="whitespace-nowrap px-3 py-3 text-xs text-muted">{entry.source_language || 'Any'} → {entry.target_language || 'Any'}</td><td className="px-3 py-3 text-xs text-muted">{entry.case_sensitive ? 'Case-sensitive' : 'Any case'}</td><td className="whitespace-nowrap px-3 py-3"><div className="flex gap-2"><Button type="button" onClick={() => edit(entry)}>Edit</Button><Button type="button" variant="danger" onClick={() => void remove(entry)}><Trash2 size={16} aria-hidden="true" />Delete</Button></div></td></tr>)}</tbody></table></div> :
      <ul className="mt-4 divide-y divide-line" aria-label="Glossary entries">{visible.map((entry) => <li key={entry.id} className="flex min-w-0 flex-wrap items-start justify-between gap-3 py-3">
        <div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{entry.source_term} <span className="text-muted">→</span> {entry.preferred_translation}</p><p className="mt-1 text-xs text-muted">{entry.source_language || 'Any source'} → {entry.target_language || 'Any target'}{entry.case_sensitive ? ' · Case-sensitive' : ''}</p></div>
        <div className="flex gap-2"><Button type="button" onClick={() => edit(entry)}>Edit</Button><Button type="button" variant="danger" onClick={() => void remove(entry)}><Trash2 size={16} aria-hidden="true" />Delete</Button></div>
      </li>)}</ul>}
    {page && <div className="mt-4 flex items-center justify-between gap-3 text-xs text-muted"><span>{page.total} total terms · {visible.length} shown on this page</span>{page.total > pageSize && <div className="flex gap-2"><Button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Previous</Button><Button type="button" disabled={offset + pageSize >= page.total} onClick={() => setOffset(offset + pageSize)}>Next</Button></div>}</div>}
  </Card>
}
