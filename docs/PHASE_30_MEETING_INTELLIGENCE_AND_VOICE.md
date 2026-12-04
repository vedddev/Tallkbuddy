# Phase 30: Meeting Intelligence and voice questions

## Implemented

The existing Meeting Intelligence component now presents a compact transcript configuration toolbar and three views: Summary, Action Items, and Ask AI. Reports show phrase coverage and evidence references. Action items show only owners and deadlines returned by the validated meeting report. Suggested questions fill an editable composer; they never submit a request. Existing TXT, Markdown, and browser Print / Save PDF exports remain available. Reports and answers stay in page memory and are not added to translation history.

The voice button is an explicit user action. It uses the existing browser AudioWorklet capture and 16 kHz mono PCM WAV encoder, combines bounded WAV chunks in memory, and uploads the result to the existing authenticated `POST /api/ai/transcribe` endpoint. That endpoint already checks session authentication, trusted Origin, CSRF, AI rate limits, file type, and maximum upload size. The client uses cookies with `credentials: 'include'` and the CSRF header; it does not set the multipart content type manually. The transcription result populates the composer for review and editing. The user must press **Ask** separately to call `POST /api/meetings/ask`; the question is not translated before Q&A.

Recording is capped at 20 seconds and is cancelled on explicit Cancel, view change, component unmount, or an active interpretation session. Voice recording is disabled while interpretation is active in the embedded workspace, avoiding simultaneous microphone capture. AudioWorklet sample loss rejects the question instead of sending a partial recording. Audio is never persisted locally or added to history. Browser permission denial, invalid or short audio, provider failures, and cancellation appear as distinct states. The user can still type a question if recording fails.

## Files changed for Phase 30

- `frontend/src/components/MeetingIntelligence.tsx`: assistant workspace, tabs, evidence, composer, voice lifecycle.
- `frontend/src/pages/MeetingIntelligencePage.tsx`: compact transcript source section.
- `frontend/src/components/MeetingInterpreter.tsx`: pass active capture status to the embedded assistant.
- `frontend/src/lib/api.ts`: authenticated multipart transcription request.
- `frontend/src/lib/audio.ts`, `frontend/src/lib/voiceQuestion.ts`: bounded in-memory WAV assembly, capture wrapper, and sample-loss notification.
- `frontend/src/test/meetingIntelligence.test.tsx`, `frontend/src/test/phase26Pages.test.tsx`, `frontend/src/test/voiceQuestion.test.tsx`, `frontend/src/test/api.test.ts`: UI, voice, and request regressions.

Other uncommitted frontend changes already existed before this phase and were preserved.

## Desktop companion architecture recommendation

The existing optional `desktop_bridge` already has explicit device enumeration (`audio_devices.py`), microphone phrase capture (`microphone.py`), WebSocket authentication and translation (`live_client.py`, `live_translate.py`), WAV playback (`wav_player.py`), and a local cable loopback diagnostic (`loopback.py`). It is a command-line Windows integration, not a background companion.

For a future lightweight Windows companion, keep the bridge as a core audio library and add a separate UI process with a system tray, explicit Start/Stop and recording indicator, privacy controls, and bounded in-memory phrase queues. A tray library plus a small native window can provide settings, captions, and consent without Electron. Register global shortcuts only while the companion is running, allow users to disable them, and reserve an emergency Stop shortcut. A floating always-on-top caption window should display finalized text from the authenticated WebSocket; it should not retain transcript text after Stop unless history is explicitly enabled. Capture WASAPI loopback only after a user selects a system output device and starts capture. Keep microphone capture as a separate explicit source; never silently switch sources or enable both. Reuse the existing authenticated desktop session flow and WebSocket contract, keep credentials in memory, and require HTTPS/WSS remotely. Meeting detection should be advisory only, based on local window/process state with user consent, and must never auto-record. Playback should remain local by default; cable routing remains an explicit experimental option. Investigate Windows audio privacy, device loss, shortcut conflicts, and background power behavior before implementation. None of these companion features were implemented in Phase 30.

## Verification

- Frontend: 198 tests passed (37 files).
- TypeScript: passed.
- Frontend production build: passed.
- Backend: 297 passed, 2 skipped.
- Desktop bridge: 51 passed.
- Automated tests use mocked media capture and provider responses; they do not prove real microphone transcription.

Headless Chrome visual previews used **mocked meeting data**. The dark desktop summary preview and light 390 px Ask AI preview rendered without document overflow; Chrome DevTools reported `clientWidth=scrollWidth` at 390 and 1440 px. These previews do not verify authenticated navigation or real-device recording. See [dark desktop](phase30-visual/dark-desktop.png) and [light mobile](phase30-visual/light-mobile-390.png).

## Manual browser checklist

1. Open Meeting Intelligence in Chrome or Edge at desktop and mobile widths, in dark and light themes. Confirm the toolbar, tabs, composer, report cards, coverage, and exports fit without horizontal overflow.
2. Select a finalized transcript, open Ask AI, and click **Voice question**. Deny microphone permission once and verify guidance and typing remain available.
3. Grant permission, speak for 1–5 seconds, stop, and confirm the microphone indicator ends and the recognized text appears in the editable composer. Edit the text, then press **Ask** manually.
4. Start and cancel a second recording, switch tabs during a third recording, then navigate away. Confirm the browser microphone indicator turns off each time.
5. While interpretation is active, check that voice-question recording is disabled with the explanatory message. Stop interpretation before using voice questions.
6. Check a long report and an incomplete transcript in both themes. Export TXT, Markdown, and Print / Save PDF.

## Limitations

- Browser audio and live Groq transcription were not manually verified in this environment. Real permission behavior, mobile browser support, and the full authenticated page layout require an interactive browser check.
- The recorder intentionally sends one complete question after Stop; it does not stream interim question text.
- `POST /api/ai/transcribe` consumes Groq quota when a user explicitly stops a valid recording. Summary and Q&A calls also consume provider quota.
- The browser's timer may be throttled in a background tab. In-memory audio is bounded even if the timer fires late, and excess audio is rejected.
- The optional desktop bridge remains experimental. No system tray, global shortcuts, WASAPI loopback companion, or external meeting-app broadcasting was added.
