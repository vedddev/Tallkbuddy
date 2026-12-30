import { useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { AlertCircle, LoaderCircle, Search } from 'lucide-react'
import { PageHeading } from '../PageHeading'
import { Button, Dialog } from './Primitives'

export function IconButton({ label, children, className = '', ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> & { label: string; children: ReactNode }) {
  return <button type="button" {...props} aria-label={label} className={`icon-btn ${className}`}>{children}</button>
}

export function Textarea({ label, hint, error, id, className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; error?: string }) {
  const generated = useId()
  const fieldId = id ?? generated
  const helpId = `${fieldId}-help`
  return <div className="grid gap-1.5"><label htmlFor={fieldId} className="text-sm font-medium">{label}</label><textarea {...props} id={fieldId} aria-invalid={Boolean(error)} aria-describedby={hint || error ? helpId : undefined} className={`field w-full resize-y ${className}`} />{(hint || error) && <p id={helpId} className={error ? 'text-xs text-[var(--color-danger)]' : 'text-xs text-muted'}>{error || hint}</p>}</div>
}

export function SearchInput({ label = 'Search', ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label?: string }) {
  return <label className="relative block"><span className="sr-only">{label}</span><Search size={16} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" /><input type="search" {...props} aria-label={label} className={`field w-full pl-10 ${props.className ?? ''}`} /></label>
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'success' | 'warning' | 'danger' }) {
  const color = tone === 'success' ? 'var(--color-success)' : tone === 'warning' ? 'var(--color-warning)' : tone === 'danger' ? 'var(--color-danger)' : 'var(--color-muted)'
  return <span className="inline-flex items-center rounded-full border border-line bg-raised px-2.5 py-1 text-xs font-medium" style={{ color }}>{children}</span>
}

export function Toggle({ label, checked, onChange, disabled = false }: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-label={label} aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={`inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors duration-150 ${checked ? 'bg-accent' : 'bg-[var(--color-field-border)]'}`}><span className={`h-5 w-5 rounded-full bg-surface transition-transform duration-150 ${checked ? 'translate-x-5' : ''}`} /></button>
}

export function SwitchField({ label, description, checked, onChange, disabled = false, className = '' }: {
  label: string; description?: ReactNode; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; className?: string
}) {
  const helpId = useId()
  return <div className={`min-w-0 rounded-lg bg-raised p-3 ${className}`}>
    <button type="button" role="switch" aria-label={label} aria-checked={checked} aria-describedby={description ? helpId : undefined} disabled={disabled} onClick={() => onChange(!checked)} className="flex w-full min-w-0 items-center justify-between gap-3 text-left disabled:opacity-60">
      <span className="min-w-0 text-sm font-medium">{label}</span><span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors duration-150 ${checked ? 'border-accent bg-accent' : 'border-[var(--color-field-border)] bg-[var(--color-field-border)]'}`}><span className={`absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full bg-surface transition-transform duration-150 ${checked ? 'translate-x-5' : ''}`} /></span>
    </button>
    {description && <p id={helpId} className="mt-1 pr-12 text-xs leading-5 text-muted">{description}</p>}
  </div>
}

export function Checkbox({ label, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: string }) {
  return <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" {...props} className={`h-4 w-4 accent-accent ${props.className ?? ''}`} /><span>{label}</span></label>
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`block animate-pulse rounded-md bg-raised ${className}`} />
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return <span role="status" className="inline-flex items-center gap-2 text-sm text-muted"><LoaderCircle size={16} className="animate-spin" aria-hidden="true" />{label}</span>
}

export function Alert({ children, tone = 'warning' }: { children: ReactNode; tone?: 'warning' | 'danger' | 'success' }) {
  const color = tone === 'danger' ? 'var(--color-danger)' : tone === 'success' ? 'var(--color-success)' : 'var(--color-warning)'
  return <div role={tone === 'danger' ? 'alert' : 'status'} className="flex items-start gap-2 rounded-lg border border-line bg-surface p-3 text-sm" style={{ color }}><AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{children}</div>
}

export function ErrorState({ title, onRetry }: { title: string; onRetry?: () => void }) {
  return <div role="alert" className="grid justify-items-center gap-3 rounded-lg border border-line bg-surface p-6 text-center"><AlertCircle size={22} className="text-[var(--color-danger)]" aria-hidden="true" /><p className="text-sm">{title}</p>{onRetry && <Button onClick={onRetry}>Retry</Button>}</div>
}

export function SectionHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-base font-semibold">{title}</h2>{description && <p className="mt-1 text-sm text-muted">{description}</p>}</div>{action}</div>
}

export const PageHeader = PageHeading
export const Modal = Dialog

export function ConfirmDialog({ open, title, description, confirmLabel, onConfirm, onCancel, busy = false }: {
  open: boolean; title: string; description: string; confirmLabel: string;
  onConfirm: () => void; onCancel: () => void; busy?: boolean
}) {
  return <Dialog open={open} title={title} onClose={onCancel} actions={<><Button onClick={onCancel}>Cancel</Button><Button variant="primary" busy={busy} onClick={onConfirm}>{confirmLabel}</Button></>}>{description}</Dialog>
}

export function Tabs({ items, value, onChange, label }: {
  items: readonly { id: string; label: string; content: ReactNode }[]
  value: string; onChange: (value: string) => void; label: string
}) {
  const generated = useId()
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const selected = items.findIndex((item) => item.id === value)
  const active = selected >= 0 ? selected : 0
  return <div><div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line">{items.map((item, index) => <button
    key={item.id} ref={(node) => { refs.current[index] = node }} id={`${generated}-tab-${index}`}
    role="tab" type="button" aria-selected={index === active} aria-controls={`${generated}-panel-${index}`}
    tabIndex={index === active ? 0 : -1} onClick={() => onChange(item.id)}
    onKeyDown={(event) => {
      let next = index
      if (event.key === 'ArrowRight') next = (index + 1) % items.length
      else if (event.key === 'ArrowLeft') next = (index - 1 + items.length) % items.length
      else if (event.key === 'Home') next = 0
      else if (event.key === 'End') next = items.length - 1
      else return
      event.preventDefault(); onChange(items[next].id); refs.current[next]?.focus()
    }} className={`shrink-0 px-3 py-2 text-sm ${index === active ? 'border-b-2 border-accent text-accent' : 'text-muted hover:text-foreground'}`}>{item.label}</button>)}</div>
    {items.map((item, index) => <div key={item.id} id={`${generated}-panel-${index}`} role="tabpanel" aria-labelledby={`${generated}-tab-${index}`} hidden={index !== active} tabIndex={0} className="pt-4">{item.content}</div>)}
  </div>
}

export function Dropdown({ label, triggerContent, items }: { label: string; triggerContent?: ReactNode; items: readonly { label: string; onSelect: () => void; disabled?: boolean }[] }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const options = useRef<Array<HTMLButtonElement | null>>([])
  return <div className="relative inline-flex" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
    <button ref={trigger} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} className={triggerContent ? 'icon-btn' : 'btn-secondary'} onClick={() => setOpen((value) => !value)} onKeyDown={(event) => { if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); requestAnimationFrame(() => options.current[0]?.focus()) } }}>{triggerContent ?? label}</button>
    {open && <div role="menu" aria-label={label} className="absolute right-0 top-full z-50 mt-1 min-w-40 rounded-lg border border-line bg-surface p-1 shadow-lg" onKeyDown={(event) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const current = options.current.indexOf(document.activeElement as HTMLButtonElement)
        const next = (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
        options.current[next]?.focus()
      }
    }}>{items.map((item, index) => <button key={item.label} ref={(node) => { options.current[index] = node }} role="menuitem" type="button" disabled={item.disabled} onClick={() => { item.onSelect(); setOpen(false); trigger.current?.focus() }} className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-raised">{item.label}</button>)}</div>}
  </div>
}
