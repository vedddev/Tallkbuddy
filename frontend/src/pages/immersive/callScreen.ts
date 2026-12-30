import listeningUrl from './assets/captions-listening.webp'
import translatedUrl from './assets/captions-translated.webp'
import workingUrl from './assets/captions-working.webp'

/** What the companion's caption window shows. The images are renders of the real window. */
export type CaptionStep = 'listening' | 'working' | 'translated'

export const SCREEN_WIDTH = 1920
export const SCREEN_HEIGHT = 1200
const FONT = "'Instrument Sans', 'Segoe UI', sans-serif"
const captionUrls: Record<CaptionStep, string> = { listening: listeningUrl, working: workingUrl, translated: translatedUrl }
/** Where the caption window sits on the call, in screen pixels. */
export const captionBox = { x: 556, y: 334, width: 900, height: 900 * 1080 / 1410 }

export type CaptionImages = Record<CaptionStep, HTMLImageElement>

export async function loadCaptionImages(): Promise<CaptionImages> {
  const load = async (step: CaptionStep) => {
    const image = new Image()
    image.src = captionUrls[step]
    await image.decode()
    return [step, image] as const
  }
  const [images] = await Promise.all([
    Promise.all((Object.keys(captionUrls) as CaptionStep[]).map(load)),
    // Canvas text does not wait for web fonts by itself.
    document.fonts?.load(`600 30px ${FONT}`).catch(() => undefined),
  ])
  return Object.fromEntries(images) as CaptionImages
}

const plan = [
  ['Bracket, left', '240', 0, 5], ['Bracket, right', '240', 0, 5], ['Hinge', '96', 3, 4], ['Cover plate', '120', 4, 4],
  ['Fastener kit', '500', 2, 3], ['Packing', '1', 6, 3], ['Shipping', '1', 8, 2],
] as const

/** An ordinary video call with a shared plan, for the caption window to sit on. */
export function drawCall(context: CanvasRenderingContext2D) {
  const text = (value: string, x: number, y: number, size: number, color: string, weight = 500) => {
    context.font = `${weight} ${size}px ${FONT}`
    context.fillStyle = color
    context.fillText(value, x, y)
  }
  const box = (x: number, y: number, width: number, height: number, radius: number, color: string) => {
    context.beginPath()
    context.roundRect(x, y, width, height, radius)
    context.fillStyle = color
    context.fill()
  }
  context.textBaseline = 'middle'
  context.textAlign = 'left'
  box(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0, '#1c1d22')
  text('Delivery review', 48, 50, 32, '#ffffff', 600)
  text('Petra is presenting', 300, 51, 26, '#a5a7b2')

  // Shared document
  box(48, 98, 1440, 972, 12, '#ffffff')
  text('Delivery plan', 96, 164, 42, '#1c1d22', 600)
  text('March', 1388, 166, 28, '#6d6f7a')
  const top = 226, row = 106, chart = 640, week = 80
  for (let column = 0; column <= 10; column++) {
    context.fillStyle = '#ececf0'
    context.fillRect(chart + column * week, top, 2, row * plan.length + 50)
    if (column < 10) text(String(column * 2 + 1), chart + column * week + 14, top + 22, 22, '#6d6f7a')
  }
  plan.forEach(([item, quantity, start, length], index) => {
    const y = top + 50 + index * row
    context.fillStyle = '#ececf0'
    context.fillRect(96, y, 1344, 2)
    text(item, 96, y + row / 2, 30, '#1c1d22')
    text(quantity, 500, y + row / 2, 30, '#6d6f7a')
    box(chart + start * week + 6, y + 29, length * week - 12, row - 58, 8, index > 4 ? '#e0a458' : '#7fa6c9')
  })

  // Participants with their cameras off
  const people = [['PW', 'Petra', '#49624f'], ['JK', 'Jonas', '#7a4a3a'], ['You', 'You', '#3f4a68']] as const
  people.forEach(([initials, name, color], index) => {
    const y = 98 + index * 330
    box(1512, y, 360, 312, 12, '#2a2b32')
    if (index === 1) { context.strokeStyle = '#8fd0a5'; context.lineWidth = 6; context.beginPath(); context.roundRect(1515, y + 3, 354, 306, 10); context.stroke() }
    context.beginPath()
    context.arc(1692, y + 138, 70, 0, Math.PI * 2)
    context.fillStyle = color
    context.fill()
    context.textAlign = 'center'
    text(initials, 1692, y + 141, 44, '#ffffff', 600)
    context.textAlign = 'left'
    text(name, 1534, y + 280, 26, '#ffffff')
  })

  // Call controls
  for (let index = 0; index < 5; index++) box(772 + index * 78, 1100, 62, 62, 31, index === 4 ? '#d64545' : '#34353d')
}

export function drawCaptions(context: CanvasRenderingContext2D, images: CaptionImages, step: CaptionStep) {
  context.drawImage(images[step], captionBox.x, captionBox.y, captionBox.width, captionBox.height)
}
