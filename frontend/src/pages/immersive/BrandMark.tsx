// Bar lengths from the AudioLines symbol already used by the TalkBuddy site.
const bars = [3, 11, 18, 7, 13, 3]

/** The same six-bar waveform is used for the 3D particle target and brand lockup. */
export function BrandMark({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2.2" strokeLinecap="round" role="img" aria-label="TalkBuddy waveform mark">
    <path d="M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3" />
  </svg>
}

export const BRAND_BAR_HEIGHTS = bars
