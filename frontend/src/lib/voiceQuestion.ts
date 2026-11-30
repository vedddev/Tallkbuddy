import { encodePcmWav, startAudioCapture, type AudioCapture } from './audio'

export const MAX_QUESTION_SECONDS = 20
const RATE = 16_000
const MAX_SAMPLES = RATE * MAX_QUESTION_SECONDS
const MIN_SAMPLES = RATE / 4

/** The existing capture engine emits complete 16 kHz mono WAV chunks. Keep only bounded PCM in memory. */
export function questionWav(chunks: readonly ArrayBuffer[]): Blob {
  let count = 0
  const pcm: Int16Array[] = []
  for (const chunk of chunks) {
    const view = new DataView(chunk)
    if (chunk.byteLength < 44 || view.getUint32(0, false) !== 0x52494646 || view.getUint32(8, false) !== 0x57415645 ||
      view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== 1 || view.getUint32(24, true) !== RATE ||
      view.getUint16(34, true) !== 16 || view.getUint32(40, true) !== chunk.byteLength - 44) {
      throw new Error('Recorded audio was invalid. Please try again.')
    }
    const samples = new Int16Array((chunk.byteLength - 44) / 2)
    for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(44 + i * 2, true)
    if (count + samples.length > MAX_SAMPLES) throw new Error('Question exceeded the 20 second recording limit.')
    pcm.push(samples)
    count += samples.length
  }
  if (count < MIN_SAMPLES) throw new Error('Speak for at least a quarter second before stopping.')
  const joined = new Float32Array(count)
  let offset = 0
  for (const block of pcm) { for (let i = 0; i < block.length; i++) joined[offset + i] = block[i] / 32768; offset += block.length }
  return new Blob([encodePcmWav(joined, RATE)], { type: 'audio/wav' })
}

export interface VoiceQuestionCapture { stop: () => Promise<Blob>; cancel: () => Promise<void> }

export async function startVoiceQuestion(): Promise<VoiceQuestionCapture> {
  const chunks: ArrayBuffer[] = []
  let bytes = 0
  let capture: AudioCapture | null = null
  let ended = false
  let overflow = false
  capture = await startAudioCapture((wav) => {
    if (ended) return
    if (bytes + wav.byteLength > MAX_SAMPLES * 2 + 44 * 20) { overflow = true; return }
    chunks.push(wav)
    bytes += wav.byteLength
  }, () => { overflow = true })
  return {
    stop: async () => {
      if (ended) throw new Error('Recording already stopped.')
      try {
        await capture!.stop()
        ended = true
        if (overflow) throw new Error('Question exceeded the recording limit. Try a shorter question.')
        return questionWav(chunks)
      } catch (cause) {
        ended = true
        try { await capture!.abort() } catch { /* preserve the original capture error */ }
        throw cause
      } finally { chunks.length = 0 }
    },
    cancel: async () => { if (!ended) { ended = true; await capture!.abort(); chunks.length = 0 } },
  }
}
