import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MeetingIntelligence } from '../components/MeetingIntelligence'
import { api } from '../lib/api'
import * as audio from '../lib/audio'
import { questionWav, startVoiceQuestion } from '../lib/voiceQuestion'
import type { TranscriptEntry, TranscriptSession } from '../lib/transcriptExport'

afterEach(() => vi.restoreAllMocks())

const session: TranscriptSession = { id: '11111111-1111-4111-8111-111111111111', startedAt: '2026-11-28T10:00:00Z', sourceLanguage: 'en', targetLanguage: 'hi' }
const entries: TranscriptEntry[] = [{ sessionId: session.id, order: 1, original: 'Hello.', translated: 'नमस्ते।', sourceLanguage: 'en', targetLanguage: 'hi', startMs: 0, endMs: 1000 }]
const wav = audio.encodePcmWav(new Float32Array(16_000).fill(0.2), 16_000)

it('combines only valid bounded WAV chunks and rejects empty or malformed audio', async () => {
  const combined = questionWav([wav, wav])
  expect(combined.type).toBe('audio/wav')
  expect(combined.size).toBe(44 + 32_000 * 2)
  expect(() => questionWav([])).toThrow(/quarter second/)
  expect(() => questionWav([new ArrayBuffer(44)])).toThrow(/invalid/)
  expect(() => questionWav(Array(21).fill(wav))).toThrow(/20 second/)
})

it('reuses audio capture and releases it on cancellation', async () => {
  let onChunk!: (chunk: ArrayBuffer) => void
  const abort = vi.fn().mockResolvedValue(undefined)
  const stop = vi.fn().mockResolvedValue(undefined)
  vi.spyOn(audio, 'startAudioCapture').mockImplementation(async (callback) => { onChunk = callback; return { stop, abort } })
  const capture = await startVoiceQuestion()
  onChunk(wav)
  await capture.cancel()
  expect(abort).toHaveBeenCalledOnce()
  expect(stop).not.toHaveBeenCalled()
})

it('rejects a question if the AudioWorklet reports dropped samples', async () => {
  let onOverflow!: () => void
  vi.spyOn(audio, 'startAudioCapture').mockImplementation(async (_chunk, overflow) => { onOverflow = overflow!; return { stop: vi.fn(), abort: vi.fn() } })
  const capture = await startVoiceQuestion()
  onOverflow()
  await expect(capture.stop()).rejects.toThrow(/shorter question/)
})

it('releases the microphone stream when stopping fails', async () => {
  const abort = vi.fn().mockResolvedValue(undefined)
  vi.spyOn(audio, 'startAudioCapture').mockResolvedValue({ stop: vi.fn().mockRejectedValue(new Error('Device disconnected')), abort })
  const capture = await startVoiceQuestion()
  await expect(capture.stop()).rejects.toThrow('Device disconnected')
  expect(abort).toHaveBeenCalledOnce()
})

it('records only on click, transcribes, and waits for manual submission', async () => {
  let onChunk!: (chunk: ArrayBuffer) => void
  const stop = vi.fn().mockImplementation(async () => onChunk(wav))
  vi.spyOn(audio, 'startAudioCapture').mockImplementation(async (callback) => { onChunk = callback; return { stop, abort: vi.fn() } })
  const transcribe = vi.spyOn(api, 'transcribeQuestion').mockResolvedValue({ text: 'What was decided?', detected_language: 'en' })
  const ask = vi.spyOn(api, 'askMeeting').mockResolvedValue({ answer: 'Not discussed.', references: [], answerable: false, coverage: { total_phrases: 1, covered_phrases: 1, omitted_phrases: 0, complete: true, selection: 'original' }, ai_generated: true })
  render(<MeetingIntelligence session={session} entries={entries} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Ask AI' }))
  expect(transcribe).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Record voice question' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Stop recording' })).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }))
  await waitFor(() => expect(screen.getByLabelText('Ask about this meeting')).toHaveValue('What was decided?'))
  expect(transcribe).toHaveBeenCalledOnce()
  expect(ask).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Ask about this meeting'), { target: { value: 'What happened next?' } })
  fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
  await waitFor(() => expect(ask).toHaveBeenCalledOnce())
  expect(ask.mock.calls[0][1]).toBe('What happened next?')
})

it('does not open a second microphone stream during a pending permission request', async () => {
  let finish!: (value: audio.AudioCapture) => void
  const abort = vi.fn().mockResolvedValue(undefined)
  const start = vi.spyOn(audio, 'startAudioCapture').mockImplementation(() => new Promise((resolve) => { finish = resolve }))
  const view = render(<MeetingIntelligence session={session} entries={entries} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Ask AI' }))
  fireEvent.click(screen.getByRole('button', { name: 'Record voice question' }))
  expect(screen.getByText('Requesting microphone permission…')).toBeInTheDocument()
  expect(start).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  finish({ stop: vi.fn(), abort })
  await waitFor(() => expect(abort).toHaveBeenCalledOnce())
  expect(start).toHaveBeenCalledOnce()
  view.unmount()
})

it('shows permission and transcription errors without submitting a question', async () => {
  vi.spyOn(audio, 'startAudioCapture').mockRejectedValueOnce(new Error('Microphone permission was denied.'))
    .mockResolvedValueOnce({ stop: async () => { throw new Error('Recording failed.') }, abort: vi.fn() })
  const transcribe = vi.spyOn(api, 'transcribeQuestion')
  const ask = vi.spyOn(api, 'askMeeting')
  render(<MeetingIntelligence session={session} entries={entries} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Ask AI' }))
  fireEvent.click(screen.getByRole('button', { name: 'Record voice question' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('permission was denied'))
  fireEvent.click(screen.getByRole('button', { name: 'Record voice question' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Stop recording' })).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Recording failed'))
  expect(transcribe).not.toHaveBeenCalled()
  expect(ask).not.toHaveBeenCalled()
})

it('keeps the question editable after a transcription failure and cancels a pending request', async () => {
  let onChunk!: (chunk: ArrayBuffer) => void
  const stop = vi.fn().mockImplementation(async () => onChunk(wav))
  vi.spyOn(audio, 'startAudioCapture').mockImplementation(async (callback) => { onChunk = callback; return { stop, abort: vi.fn() } })
  let reject!: (reason: Error) => void
  const transcribe = vi.spyOn(api, 'transcribeQuestion').mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail }))
    .mockRejectedValueOnce(new Error('AI service failed'))
  const view = render(<MeetingIntelligence session={session} entries={entries} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Ask AI' }))
  fireEvent.change(screen.getByLabelText('Ask about this meeting'), { target: { value: 'Draft question' } })
  fireEvent.click(screen.getByRole('button', { name: 'Record voice question' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Stop recording' })).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }))
  await waitFor(() => expect(transcribe).toHaveBeenCalledOnce())
  expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(transcribe.mock.calls[0][1]?.aborted).toBe(true)
  reject(new Error('Late provider failure'))
  expect(screen.getByLabelText('Ask about this meeting')).toHaveValue('Draft question')
  fireEvent.click(screen.getByRole('button', { name: 'Record voice question' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Stop recording' })).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('AI service failed'))
  expect(screen.getByLabelText('Ask about this meeting')).toHaveValue('Draft question')
  view.unmount()
})

it('disables voice recording during active interpretation and cleans up on unmount', async () => {
  const abort = vi.fn().mockResolvedValue(undefined)
  vi.spyOn(audio, 'startAudioCapture').mockResolvedValue({ stop: vi.fn(), abort })
  const view = render(<MeetingIntelligence session={session} entries={entries} captureActive />)
  fireEvent.click(screen.getByRole('tab', { name: 'Ask AI' }))
  expect(screen.getByRole('button', { name: 'Record voice question' })).toBeDisabled()
  view.rerender(<MeetingIntelligence session={session} entries={entries} />)
  fireEvent.click(screen.getByRole('button', { name: 'Record voice question' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Stop recording' })).toBeInTheDocument())
  view.unmount()
  await waitFor(() => expect(abort).toHaveBeenCalledOnce())
})
