export function MeasuredWaveform({ level }: { level: number }) {
  const amplitude = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0))
  return <span className="inline-flex h-5 items-center gap-[2px]" aria-hidden="true">
    {[.55, .8, 1, .8, .55].map((weight, index) => <span key={index}
      className="capture-level-bar w-[3px] rounded-full bg-accent"
      style={{ height: `${Math.round(3 + 17 * amplitude * weight)}px`, opacity: amplitude > 0 ? 1 : .4 }} />)}
  </span>
}
