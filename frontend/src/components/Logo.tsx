import { Link } from 'react-router-dom'
import { BrandMark } from '../pages/immersive/BrandMark'

export function Logo({ compact = false, to = '/' }: { compact?: boolean; to?: string }) {
  return <Link to={to} className="inline-flex min-w-0 items-center gap-2.5 font-semibold tracking-tight text-foreground" aria-label="TalkBuddy home">
    <BrandMark className="h-9 w-9 shrink-0" />
    {!compact && <span className="truncate text-lg">TalkBuddy</span>}
  </Link>
}