import { useEffect, useRef } from 'react'
import { LOOP_MS, loaderFrameAt } from '../lib/loaderMotion'
import { BrandMarkShapes } from '../pages/immersive/BrandMark'

export function TalkBuddyLoader({ label = 'Loading', fullPage = false }: { label?: string; fullPage?: boolean }) {
  const groupRef = useRef<SVGGElement>(null)
  const shapeRef = useRef<SVGPathElement>(null)
  const logoRef = useRef<SVGGElement>(null)
  const shadowRef = useRef<SVGEllipseElement>(null)

  useEffect(() => {
    const apply = (elapsed: number) => {
      const frame = loaderFrameAt(elapsed)
      groupRef.current?.setAttribute('transform', frame.transform)
      shapeRef.current?.setAttribute('d', frame.path)
      shapeRef.current?.setAttribute('fill', frame.color)
      logoRef.current?.setAttribute('opacity', String(frame.logoOpacity))
      shadowRef.current?.setAttribute('rx', String(frame.shadowRadius))
      shadowRef.current?.setAttribute('ry', String(frame.shadowHeight))
      shadowRef.current?.setAttribute('opacity', String(frame.shadowOpacity))
    }
    const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
    let frameId = 0
    let start: number | null = null
    let lastPaint = -Infinity
    const tick = (now: number) => {
      if (start === null) start = now
      if (now - lastPaint >= 1000 / 60 - 1) {
        apply(now - start)
        lastPaint = now
      }
      frameId = window.requestAnimationFrame(tick)
    }
    const updateMotion = () => {
      if (frameId) window.cancelAnimationFrame(frameId)
      frameId = 0
      start = null
      lastPaint = -Infinity
      if (media?.matches || typeof window.requestAnimationFrame !== 'function') apply(LOOP_MS / 2)
      else frameId = window.requestAnimationFrame(tick)
    }
    updateMotion()
    media?.addEventListener?.('change', updateMotion)
    return () => {
      if (frameId) window.cancelAnimationFrame(frameId)
      media?.removeEventListener?.('change', updateMotion)
    }
  }, [])

  const initial = loaderFrameAt(0)
  return <div role="status" aria-label={label} className={`tb-loader ${fullPage ? 'tb-loader-fullpage' : ''}`}>
    <svg viewBox="0 0 120 126" width="120" height="126" aria-hidden="true" focusable="false">
      <ellipse ref={shadowRef} cx="60" cy="114" rx={initial.shadowRadius} ry={initial.shadowHeight} fill="#000" opacity={initial.shadowOpacity} />
      <g ref={groupRef} transform={initial.transform}>
        <path ref={shapeRef} d={initial.path} fill={initial.color} stroke="var(--color-border)" strokeWidth=".55" />
        <g ref={logoRef} transform="scale(1.3333)" opacity="0"><BrandMarkShapes /></g>
      </g>
    </svg>
  </div>
}
