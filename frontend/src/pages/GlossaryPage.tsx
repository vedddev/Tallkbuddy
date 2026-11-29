import { GlossarySettings } from '../components/GlossarySettings'
import { PageHeading } from '../components/PageHeading'

export function GlossaryPage() {
  return <div className="min-w-0 space-y-5"><PageHeading eyebrow="YOUR TERMINOLOGY" title="Personal Glossary" description="Guide translation of names and technical terms. Exact wording is not guaranteed; changes to an active interpreter take effect after reconnecting." /><GlossarySettings dialogMode /></div>
}
