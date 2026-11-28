# Phase 21 — Microphone interpretation

## Architecture

The interpretation page offers **Microphone** (`/microphone`) and **Browser Tab Audio** (`/meeting`). Switching sources navigates between these routes, unmounts the previous capture, and closes its WebSocket and speech queue. Both routes use the same AudioWorklet, energy-based VAD, 16 kHz mono PCM WAV encoder, authenticated `/ws/translate` connection, captions, glossary-aware final translation, optional interim captions, TTS fallback, diagnostics, and history opt-in. The optional Windows desktop bridge and VB-CABLE are independent of browser interpretation.

## Microphone capture and permission

`getUserMedia` runs only after **Start interpretation**. The device menu uses `enumerateDevices`; browsers may hide names and IDs until permission is granted. An empty selection requests the browser default microphone. A selected ID uses an exact constraint, so a missing input fails instead of switching devices silently. Device changes refresh the menu; loss of the selected device or an ended media track stops the active session. The capture requests mono, echo cancellation, noise suppression, and automatic gain control where supported. The browser's actual AudioContext rate feeds the shared worklet; the encoder produces complete 16 kHz WAV phrases. No raw audio is saved.

**Mute microphone** disables the selected audio track and resets the unfinished VAD phrase. It leaves the authorized stream open, so unmuting does not request permission again. Pause also resets the unfinished phrase. Stop, source navigation, track end, and terminal connection failure release the MediaStream tracks, AudioContext, worklet, buffers, socket, and playback queue. A transient WebSocket disconnect pauses capture during bounded reconnection; phrases are not replayed after reconnect.

## Feedback prevention

Use headphones whenever possible. The optional **Suppress microphone during translated speech** setting mutes the microphone only after browser speech emits `onstart` or generated WAV emits `onplaying`. It unmutes when playback ends or fails, unless manual microphone mute remains enabled. Queue callbacks from a stopped session cannot reopen capture. This setting can miss speech spoken while translated audio is playing; browser echo cancellation alone cannot guarantee feedback prevention. It is off by default so users can choose that trade-off.

## Privacy and compatibility

Audio capture is off until the user presses Start and grants permission. The existing session cookie, WebSocket Origin validation, queue bounds, and history consent remain in force. Provisional captions are never translated, spoken, stored, or exported. Current-session TXT/SRT/PDF export is available in both source modes and uses finalized captions only. Browser speech needs a matching installed voice; Azure is optional and must be enabled on the backend. The browser never broadcasts translated audio into a meeting application.

Use a current Chromium-based browser on localhost or HTTPS for microphone and tab-audio capture. Device labels, capture constraints, and tab-audio support depend on browser and OS. Physical microphone quality, echo cancellation, and audible Hindi/Marathi playback require real-device checks.

## Manual browser check

1. Sign in, open `/microphone`, confirm that no permission prompt appears until Start, and select the browser default or an explicitly listed microphone.
2. Start, grant permission, confirm the input meter moves, speak a complete English phrase, and check original and Hindi captions plus local translated playback. Repeat with Marathi.
3. Toggle manual microphone mute and verify the meter drops to zero and no new phrases are sent. Unmute and speak again.
4. Enable playback suppression, use speakers only in a controlled test, and verify the microphone status changes to *Suppressed during translated speech* when audio starts and returns to *Connected* afterward. Repeat with a missing voice or failed playback; captions must remain.
5. Pause, resume, stop, switch to `/meeting`, unplug the selected microphone, and disconnect the WebSocket. Verify tracks and playback stop without stale speech.
6. In `/meeting`, share a tab with audio and verify the existing listener still works. Check exports with history saving off and, separately, with explicit opt-in.

Automated tests use mocked media devices and speech playback; they do not prove physical microphone capture, acoustic feedback prevention, or real provider output.

## Test results and limitations

Automated regression results on the local Windows workspace: backend `266 passed, 2 skipped` (one Starlette/httpx deprecation warning), desktop bridge `51 passed`, frontend `134 passed`; TypeScript typecheck and Vite production build passed. These tests use mocked browser media and speech events. Real browser and device verification remains **NOT VERIFIED**. A selected device may disappear between enumeration and permission; that request fails with an actionable error. Some browsers do not expose microphone labels before permission. Feedback suppression intentionally drops microphone speech during playback and does not replace headphones.
