export const LOOP_MS = 2000
const BALL = '#070708'
// Same violet and five audio strokes as public/favicon.svg.
const LOGO = '#8B5CF6'
export const AUDIO_BARS = 'M11 29v6M21 20v24M32 13v38M43 23v18M53 29v6'

const clamp01 = (value: number) => Math.max(0, Math.min(1, value))
const quintic = (value: number) => {
  const x = clamp01(value)
  return x * x * x * (x * (x * 6 - 15) + 10)
}

function blend(from: string, to: string, amount: number): string {
  const first = parseInt(from.slice(1), 16)
  const last = parseInt(to.slice(1), 16)
  const channel = (shift: number) => Math.round(((first >> shift) & 255) * (1 - amount) + ((last >> shift) & 255) * amount)
  return `rgb(${channel(16)} ${channel(8)} ${channel(0)})`
}

// A circle and rounded square have the same 32-point topology. Catmull-Rom
// controls keep the interpolated SVG boundary smooth at every frame.
function outline(morph: number): string {
  const exponent = 2 + 4 * morph
  const points = Array.from({ length: 32 }, (_, index) => {
    const angle = index * Math.PI / 16
    const curve = (value: number) => Math.sign(value) * Math.abs(value) ** (2 / exponent)
    return [32 + 28 * curve(Math.cos(angle)), 32 + 28 * curve(Math.sin(angle))]
  })
  const point = (index: number) => points[(index + points.length) % points.length]
  const format = (value: number) => value.toFixed(2)
  let path = `M ${format(points[0][0])} ${format(points[0][1])}`
  for (let index = 0; index < points.length; index++) {
    const previous = point(index - 1)
    const current = point(index)
    const next = point(index + 1)
    const following = point(index + 2)
    path += ` C ${format(current[0] + (next[0] - previous[0]) / 6)} ${format(current[1] + (next[1] - previous[1]) / 6)} ${format(next[0] - (following[0] - current[0]) / 6)} ${format(next[1] - (following[1] - current[1]) / 6)} ${format(next[0])} ${format(next[1])}`
  }
  return `${path} Z`
}

export function loaderFrameAt(elapsedMs: number) {
  const progress = ((elapsedMs % LOOP_MS) + LOOP_MS) % LOOP_MS / LOOP_MS
  const height = 4 * progress * (1 - progress) // physical parabolic flight
  const morph = quintic(Math.min(progress, 1 - progress) / .36)
  const impact = 1 - quintic(Math.min(progress, 1 - progress) / .11)
  const travel = Math.abs(1 - 2 * progress) * (1 - impact)
  const scaleX = 1 + .17 * impact - .045 * travel
  const scaleY = 1 - .19 * impact + .075 * travel
  return {
    path: outline(morph),
    color: blend(BALL, LOGO, morph),
    barsOpacity: morph,
    transform: `translate(60 ${82 - 55 * height}) scale(${(.75 * scaleX).toFixed(4)} ${(.75 * scaleY).toFixed(4)}) translate(-32 -32)`,
    shadowRadius: 22 - 8 * height,
    shadowHeight: 3.5 - 1.5 * height,
    shadowOpacity: .23 - .16 * height,
    morph,
    height,
  }
}
