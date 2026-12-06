# Continuous audio segmentation and idle connection verification

## Failure and change

The browser and desktop RMS segmenters previously waited for 700 ms of silence, accepted a short 180 ms pause only at the 12-second cap, and otherwise reset without emitting a phrase. Continuous speech or music above the energy threshold could therefore discard every 12-second window. With no finalized WAV and no other client message, the backend's 60-second receive timeout returned `idle_timeout`.

Both capture paths now use a 10-second default hard cap. Normal 700 ms silence still ends a phrase; a 180 ms quiet interval after 80% of the cap is a preferred natural boundary. At the cap, the current segment is finalized and capture continues immediately with a new phrase, without overlapping audio samples or waiting for another onset. Final WAVs remain mono 16 kHz PCM and the existing bounded phrase queues and provider concurrency controls remain in place. A pure energy VAD cannot reliably distinguish music from speech, and a hard split may still divide a spoken word; sample-continuity tests do not prove transcription continuity.

An authenticated `{ "type": "ping" }` control message after `ready` receives `{ "type": "pong" }`. The browser sends a control heartbeat every 20 seconds while its translation socket is open; the desktop CLI and companion send one when no phrase has been exchanged for 20 seconds. Heartbeats contain no audio and trigger no provider call. The backend still closes a connection that receives no messages within `WS_IDLE_TIMEOUT_SECONDS` (60 seconds by default), validates the session on every message, and enforces its existing connection and phrase limits. Background-tab timer throttling or a failed network can still cause disconnection.

## Manual verification — not yet performed

Use a development backend with configured provider credentials only after explicitly approving billable calls. Do not use sensitive speech or videos. From `F:\talkbuddy` in separate PowerShell windows, follow `backend/README.md` and `frontend/README.md` to start PostgreSQL, FastAPI and Vite. For desktop, use:

```powershell
.\desktop_bridge\.venv\Scripts\python.exe -m desktop_bridge.main devices
.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion
```

1. **Browser tab:** Sign in, open `/meeting` in Chrome or Edge, explicitly share a tab playing non-sensitive continuous speech with tab audio enabled, and start interpretation. Check original and translated captions within each approximately 10-second segment, phrase counts, queue depth, dropped samples, and the absence of the old long-phrase warning. Repeat with a podcast or speech over background music. Speak or play material with natural pauses and check that segments end on the pauses. Test Hindi and Marathi separately.
2. **Browser idle/recovery:** Leave an authorized capture session open during a long quiet interval, then resume speech. Check that it remains connected; Stop, pause/resume, close the shared tab, disconnect the network, and sign out. Confirm no capture, playback, or heartbeat continues after Stop or logout. Inspect browser Network WebSocket frames for `ping`/`pong` if needed; do not export frames containing conversation data.
3. **Windows WASAPI:** In the desktop companion, sign in, select System audio and the current playback endpoint, read the scope disclosure, and explicitly authorize capture. Play a non-sensitive YouTube speech video through that endpoint for over 30 seconds without pauses. Check finalized floating captions, bounded phrase counters, and no unsafe translated playback into that same endpoint. Repeat with music under speech and with natural pauses. Pause/resume, stop from the tray, and quit; confirm the audio stream and worker terminate. Endpoint loopback captures all audio on the chosen playback endpoint, not one application in isolation.

Record PASS, FAIL, or NOT VERIFIED for each scenario and actual caption latency from diagnostics. These checks have not been run on real browser-tab or WASAPI audio as part of this fix.
