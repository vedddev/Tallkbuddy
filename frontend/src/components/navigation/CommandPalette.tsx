import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Search, X } from 'lucide-react'
import { navigationSections } from './items'

const keywords: Record<string, string> = {
  '/dashboard': 'home overview', '/translate': 'text language', '/microphone': 'mic speech',
  '/meeting': 'tab listen interpretation', '/meeting-intelligence': 'summary questions report',
  '/history': 'sessions transcripts', '/glossary': 'terms vocabulary',
  '/diagnostics': 'latency performance', '/settings': 'preferences theme',
  '/help': 'support guide', '/profile': 'account',
}

export function CommandPalette({ open, onClose, onNavigate }: { open: boolean; onClose: () => void; onNavigate: (to: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  const listId = useId()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const matches = useMemo(() => navigationSections.flatMap((section) => section.items.map((item) => ({ ...item, section: section.label })))
    .filter((item) => `${item.label} ${item.section} ${keywords[item.to] ?? ''}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())), [query])

  useEffect(() => {
    const node = dialog.current
    if (!node) return
    if (open) {
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      if (!node.open) node.showModal()
      input.current?.focus()
    } else if (node.open) {
      node.close()
      previousFocus.current?.focus()
    }
    return () => { if (node.open) { node.close(); previousFocus.current?.focus() } }
  }, [open])

  const close = () => { setQuery(''); setSelected(0); onClose() }
  const choose = (to: string) => { close(); onNavigate(to) }
  const keyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setSelected((current) => matches.length ? (current + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length : 0)
    } else if (event.key === 'Enter' && matches[selected]) {
      event.preventDefault(); choose(matches[selected].to)
    } else if (event.key === 'Tab') {
      const controls = dialog.current?.querySelectorAll<HTMLElement>('input, button:not([disabled])')
      if (!controls?.length) return
      const first = controls[0], last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
  }
  return <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); close() }} onKeyDown={keyDown} aria-label="Command palette" className="dialog-enter command-palette w-[min(92vw,560px)] rounded-xl border border-line bg-surface p-0 text-foreground shadow-2xl backdrop:bg-black/65">
    <div className="flex items-center gap-3 border-b border-line px-4"><Search size={18} aria-hidden="true" className="text-muted" /><input ref={input} value={query} onChange={(event) => { setQuery(event.target.value); setSelected(0) }} role="combobox" aria-label="Search commands" aria-autocomplete="list" aria-expanded="true" aria-controls={listId} aria-activedescendant={matches[selected] ? `${listId}-${selected}` : undefined} placeholder="Search pages and features" className="h-14 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted" /><button type="button" className="icon-btn" onClick={close} aria-label="Close command palette"><X size={17} /></button></div>
    <div id={listId} role="listbox" aria-label="Navigation commands" className="max-h-[min(60vh,430px)] overflow-y-auto p-2">
      {matches.length ? navigationSections.map((section) => {
        const items = matches.filter((item) => item.section === section.label)
        return items.length ? <div key={section.label} role="group" aria-label={section.label}><p className="px-3 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-widest text-muted">{section.label}</p>{items.map((item) => {
          const position = matches.findIndex((match) => match.to === item.to)
          const Icon = item.icon
          return <button id={`${listId}-${position}`} key={item.to} type="button" role="option" aria-selected={selected === position} onMouseEnter={() => setSelected(position)} onClick={() => choose(item.to)} className="command-option flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm"><Icon size={16} aria-hidden="true" />{item.label}</button>
        })}</div> : null
      }) : <p className="px-4 py-8 text-center text-sm text-muted">No matching pages. Try another search.</p>}
    </div>
    <p className="border-t border-line px-4 py-2 text-xs text-muted">Use ↑ ↓ to navigate · Enter to open · Esc to close</p>
  </dialog>
}
