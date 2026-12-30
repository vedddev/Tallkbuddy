import type { ReactNode } from 'react'

export function PageHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div className="min-w-0"><h1 className="page-title">{title}</h1><p className="mt-3 max-w-2xl text-base text-muted">{description}</p></div>{action}</div>
}
