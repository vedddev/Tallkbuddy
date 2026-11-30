import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'

export type SelectOption = { value: string; label: string; description?: string; icon?: ReactNode; disabled?: boolean }

export function CustomSelect({ id, label, value, options, onChange, disabled = false, hint, error, className = '' }: {
  id: string; label: string; value: string; options: readonly SelectOption[]; onChange: (value: string) => void
  disabled?: boolean; hint?: string; error?: string; className?: string
}) {
  const listId = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef<number | null>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const selected = options.find((option) => option.value === value)
  const searchable = options.length > 7
  const visible = useMemo(() => options.filter((option) => `${option.label} ${option.description ?? ''}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())), [options, query])
  const enabled = visible.filter((option) => !option.disabled)

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  useEffect(() => { if (disabled) setOpen(false) }, [disabled])
  useEffect(() => () => { if (closeTimer.current !== null) window.clearTimeout(closeTimer.current) }, [])

  const show = () => {
    if (disabled) return
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current)
    setClosing(false)
    setQuery('')
    setActive(Math.max(0, options.filter((option) => !option.disabled).findIndex((option) => option.value === value)))
    setOpen(true)
    window.requestAnimationFrame(() => (searchable ? search.current : list.current)?.focus())
  }
  const close = (restoreFocus = false) => {
    setOpen(false)
    setQuery('')
    setClosing(true)
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => { setClosing(false); closeTimer.current = null }, 150)
    if (restoreFocus) trigger.current?.focus()
  }
  const choose = (option: SelectOption) => {
    if (option.disabled) return
    onChange(option.value)
    close(true)
  }
  const keyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') { if (open) { event.preventDefault(); close(true) }; return }
    if (event.key === 'Tab') { close(); return }
    if (!open && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) { event.preventDefault(); show(); return }
    if (!open) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      if (!enabled.length) return
      setActive((current) => event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length)
    } else if (event.key === 'Enter' && enabled[active]) { event.preventDefault(); choose(enabled[active]) }
  }
  const helpId = `${id}-help`
  return <div ref={root} className={`relative min-w-0 ${className}`} onKeyDown={keyDown}>
    <span className="mb-1.5 block text-xs font-semibold text-muted" id={`${id}-visible-label`}>{label}</span>
    {/* The visually hidden native control preserves form and existing change contracts. */}
    <label htmlFor={id} className="sr-only">{label}</label>
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} tabIndex={-1} aria-hidden="true" className="sr-only">
      {options.map((option) => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
    </select>
    <button ref={trigger} type="button" disabled={disabled} aria-label={`Choose ${label}: ${selected?.label ?? 'No selection'}`} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-invalid={Boolean(error)} aria-describedby={hint || error ? helpId : undefined} onClick={() => open ? close() : show()} className="field flex h-10 w-full min-w-0 items-center justify-between gap-2 text-left font-medium hover:border-muted disabled:opacity-60">
      <span className="flex min-w-0 items-center gap-2 truncate">{selected?.icon}<span className="truncate">{selected?.label ?? 'Select an option'}</span></span><ChevronDown size={16} className={`shrink-0 text-muted transition-transform duration-150 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
    </button>
    {(open || closing) && <div aria-hidden={!open} className={`absolute left-0 top-full z-[60] mt-1.5 w-full overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-popover)] ${open ? 'motion-safe:animate-[dialog-enter_.18s_ease-out]' : 'pointer-events-none motion-safe:animate-[dropdown-out_.15s_ease-in_forwards]'}`}>
      {searchable && <div className="relative border-b border-line p-2"><Search size={15} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" /><input ref={search} type="search" value={query} onChange={(event) => { setQuery(event.target.value); setActive(0) }} placeholder={`Search ${label.toLowerCase()}`} aria-label={`Search ${label}`} aria-controls={listId} aria-activedescendant={enabled[active] ? `${listId}-${options.indexOf(enabled[active])}` : undefined} className="field h-9 w-full pl-8 text-sm" /></div>}
      <div ref={list} id={listId} role="listbox" tabIndex={-1} aria-label={`${label} options`} aria-activedescendant={!searchable && enabled[active] ? `${listId}-${options.indexOf(enabled[active])}` : undefined} className="max-h-64 overflow-y-auto p-1.5 outline-none">
        {visible.length ? visible.map((option) => <button id={`${listId}-${options.indexOf(option)}`} key={option.value} type="button" role="option" tabIndex={-1} aria-selected={option.value === value} disabled={option.disabled} onMouseEnter={() => { if (!option.disabled) setActive(enabled.indexOf(option)) }} onClick={() => choose(option)} className={`flex w-full min-w-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors duration-150 hover:bg-raised focus-visible:bg-raised ${option === enabled[active] ? 'bg-raised' : ''} ${option.disabled ? 'opacity-50' : ''}`}>
          {option.icon && <span className="shrink-0 text-muted" aria-hidden="true">{option.icon}</span>}<span className="min-w-0 flex-1"><span className="block truncate font-medium">{option.label}</span>{option.description && <span className="block truncate text-xs text-muted">{option.description}</span>}</span>{option.value === value && <Check size={15} className="shrink-0 text-accent" aria-hidden="true" />}
        </button>) : <p className="px-3 py-5 text-center text-xs text-muted">No matching options</p>}
      </div>
    </div>}
    {(hint || error) && <p id={helpId} className={`mt-1.5 text-xs ${error ? 'text-[var(--color-danger)]' : 'text-muted'}`}>{error || hint}</p>}
  </div>
}
