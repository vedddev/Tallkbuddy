import { useSyncExternalStore } from 'react'

// The free server sleeps after 15 quiet minutes and then takes up to a minute to answer.
// A slow request only counts as waking when nothing has answered recently, so long AI requests do not.
const AWAKE_FOR = 14 * 60_000
const WAKING_AFTER = 4_000
const SLOW_AFTER = 75_000

export type WakeState = 'awake' | 'waking' | 'slow'

const waiting = new Set<{ since: number }>()
const listeners = new Set<() => void>()
let lastAnswer = -Infinity
let state: WakeState = 'awake'
let timer: ReturnType<typeof setTimeout> | undefined

function update() {
  clearTimeout(timer)
  let next: WakeState = 'awake'
  if (waiting.size && Date.now() - lastAnswer > AWAKE_FOR) {
    const waited = Date.now() - Math.min(...[...waiting].map(({ since }) => since))
    next = waited >= SLOW_AFTER ? 'slow' : waited >= WAKING_AFTER ? 'waking' : 'awake'
    if (next !== 'slow') timer = setTimeout(update, (next === 'awake' ? WAKING_AFTER : SLOW_AFTER) - waited)
  }
  if (next !== state) { state = next; listeners.forEach((listener) => listener()) }
}

/** Replies that come from the hosting in front of the server, not from TalkBuddy. */
export const isGatewayStatus = (status: number) => status === 502 || status === 503 || status === 504

/** Call when the server has shown it is awake, such as with a live message. */
export function serverAnswered() {
  lastAnswer = Date.now()
  if (state !== 'awake') update()
}

/** Call when starting to wait. Call the result once when done, saying whether the server itself answered. */
export function waitForServer(): (answered: boolean) => void {
  const entry = { since: Date.now() }
  waiting.add(entry)
  update()
  return (answered) => {
    waiting.delete(entry)
    if (answered) lastAnswer = Date.now()
    update()
  }
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const useServerWake = () => useSyncExternalStore(subscribe, () => state)
