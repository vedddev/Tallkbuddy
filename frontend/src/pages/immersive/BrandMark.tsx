import { useId } from 'react'

const BUBBLE = 'M24 4.5C35.6 4.5 44 12.3 44 23S35.6 41.5 24 41.5c-2.3 0-4.5-.3-6.5-.9L8.8 44.4A1.5 1.5 0 0 1 6.7 42.7L8 35.3C5.5 32 4 27.8 4 23 4 12.3 12.4 4.5 24 4.5z'

/** The buddy: a speech bubble whose eyes are two sound bars, drawn on a 48 by 48 grid. Keep public/favicon.svg the same. */
export function BrandMarkShapes() {
  // Each copy needs its own gradient ids: a gradient inside a hidden copy would not paint.
  const id = `buddy${useId().replace(/\W/g, '')}`
  return <>
    <defs>
      <radialGradient id={`${id}-cool`} cx=".1" cy="0" r=".8"><stop stopColor="#5aa2f7" /><stop offset="1" stopColor="#5aa2f7" stopOpacity="0" /></radialGradient>
      <radialGradient id={`${id}-warm`} cx=".95" cy=".95" r=".75"><stop stopColor="#ffb37a" /><stop offset=".45" stopColor="#f4606c" /><stop offset="1" stopColor="#f4606c" stopOpacity="0" /></radialGradient>
    </defs>
    <path d={BUBBLE} fill="#6a3df0" />
    <path d={BUBBLE} fill={`url(#${id}-cool)`} />
    <path d={BUBBLE} fill={`url(#${id}-warm)`} />
    <rect x="15.5" y="16" width="5" height="13" rx="2.5" fill="#fff" />
    <rect x="27.5" y="16" width="5" height="13" rx="2.5" fill="#fff" />
  </>
}

/** Decorative: it always sits beside the name or inside a labelled link. */
export function BrandMark({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 48 48" aria-hidden="true" focusable="false"><BrandMarkShapes /></svg>
}
