# Phase 32: Desktop interpretation and system audio

## Status and verification boundary

The PySide6 companion now supports explicitly started microphone interpretation and Windows playback-endpoint loopback interpretation. Both sources feed one authenticated desktop WebSocket worker and the existing bridge phrase segmentation and 16 kHz mono PCM WAV path. System audio is **captions only** to prevent digital loopback of translated speech. Microphone speech playback is optional and requires an explicitly selected non-cable output and a configured backend speech service.

Automated tests use synthetic samples, fake audio devices, fake sockets, and offscreen Qt. They do not prove physical microphone capture, playback-endpoint audio capture, translation quality, audible playback, or tray behavior on an interactive desktop. No real speech was captured and no paid AI request was made during this phase.

## Capture architecture

- Microphone: `MicrophoneSource` calls the existing `desktop_bridge.microphone.capture_microphone`. Its nonblocking audio callback pushes into a 64-block queue. The existing adaptive voice gate, silence detection, pre-roll, stereo-to-mono conversion, and resampling emit finalized 16 kHz mono PCM WAV phrases. The new callbacks report actual stream readiness and RMS level without logging device names or audio.
- System audio: `LoopbackSource` uses PyAudioWPatch's WASAPI loopback input associated with a Windows **playback endpoint**. It uses the same `PhraseSegmenter` and `CapturedPhrase` format. Its callback only copies float32 frames into a bounded 64-block queue. The processing thread downmixes stereo and performs the same 16 kHz WAV encoding. Device enumeration verifies `isLoopbackDevice`; the default is the current Windows playback endpoint, and an explicit loopback endpoint can be selected.
- The `LiveWorker` runs off the Qt UI thread. A capture thread pushes completed phrases into a three-phrase queue. One translation worker sends phrases in order. Full queues increment a visible discarded-phrase count. No uncertain phrase is replayed after a disconnect.
- Pause suppresses new input frames and resets the phrase segmenter; Stop sets cancellation flags, closes the socket, waits for capture and cancellation workers, and clears queued phrases. A bounded WebSocket close timeout permits the backend's normal close frame. Unexpected device or socket errors end the session and require a new explicit Start.
- The window limits caption text to 100 blocks per panel. A 1-second timer reports elapsed session time, captured/discarded phrase counts, and a throttled meter uses measured RMS. It does not synthesize activity or partial captions.

The playback endpoint loopback may contain audio from **multiple applications** using that endpoint. It is not application-specific capture. The companion asks for confirmation immediately before system capture begins. Selecting a device or opening the window does not record.

## Backend, authentication, and speech

Sign-in uses the existing origin-checked backend login. The session cookie remains in process memory, and the existing `/ws/translate` protocol sends `start` then complete binary WAV phrases. Source/target languages come from `shared/languages.json`; `auto` omits the STT language hint. Detected-language metadata is shown only when the server returns it. The desktop client retains the server's ordering and validation, with a captions-only start option that does not wait for a speech event.

Microphone mode requests generated WAV speech only when a user explicitly selects a local output. If the backend says speech is not configured at handshake, the client reconnects **before any audio phrase is sent** with speech synthesis off and continues with captions. System mode always requests captions only. Optional microphone playback accepts validated PCM WAV and writes in cancellable blocks to an explicitly selected physical output; CABLE Input is rejected. The microphone is paused during local playback and then resumes unless the user paused or stopped the session. This can miss live speech during playback. Headphones are recommended; acoustic echo cancellation and feedback suppression are not guaranteed. The companion does not broadcast translated speech to calling applications.

History remains off. Audio and transcripts are not saved by the companion. Copy captions places only the currently visible finalized text on the user's clipboard. Clear removes those captions. Logout clears in-memory credentials and captions after stopping workers.

## Dependencies and footprint

`desktop_companion/requirements.txt` reuses the existing bridge dependencies and PySide6 Essentials, and adds `PyAudioWPatch==0.2.12.9` on Windows. Its Windows CPython 3.11 wheel downloaded at **99.9 kB**; the installed package directory measured **94.3 KiB**, excluding metadata and pip cache. It adds no local AI model. [PyAudioWPatch package](https://pypi.org/project/PyAudioWPatch/), [WASAPI loopback API](https://github.com/s0d3s/PyAudioWPatch).

On this Windows machine, read-only PyAudioWPatch enumeration found four WASAPI loopback endpoints, with a headphone endpoint marked as the current default. This confirms discovery only. It does not prove that a loopback stream can open or that speech is received.

An offscreen Qt render showed no horizontal scrolling at the 560 px window width. Its font backend did not load the system Devanagari fallback, so native Windows multilingual rendering remains unverified. A process working-set query failed in this development environment; **idle RAM and active CPU/RAM were not measured**. No zero resource values are claimed.

## Local launch and manual Windows verification

From `F:\talkbuddy` in PowerShell:

```powershell
.\desktop_bridge\.venv\Scripts\python.exe -m pip install -r .\desktop_companion\requirements.txt
.\desktop_bridge\.venv\Scripts\python.exe -m desktop_bridge.main devices
.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion
```

Start the existing FastAPI backend separately using the repository's backend README. In the companion Settings, use the local backend origin. For a remote server, HTTPS/WSS is required. Sign in to an existing account; credentials are not saved. The backend must have working Groq configuration for translation. Optional generated speech requires its existing Azure configuration; otherwise captions continue.

**Manual checklist â€” NOT VERIFIED here:**

1. Confirm no capture begins on launch, sign-in, device refresh, or source selection.
2. Select a physical microphone (or the current default), source `auto` or English, and Hindi target. Press Start. Speak a short non-sensitive English phrase. Observe the measured activity meter, finalized original and Hindi captions, detected-language label if returned, and phrase counters. Repeat for Marathi.
3. If optional Azure TTS is configured, select physical headphones and confirm translated speech is audible locally. Check that capture pauses during playback and resumes. Without Azure, confirm the captions-only fallback appears. Do not select CABLE Input for this mode.
4. Pause, resume, stop during connection and during processing, and confirm the microphone indicator and stream stop. Unplug the selected microphone and confirm an actionable error and no automatic switch.
5. Select System audio. Read the consent dialog; decline once and verify no capture. Accept, select the default or explicit playback endpoint, play a non-sensitive YouTube speech video through that endpoint, and check finalized captions. Repeat Hindi and Marathi. Verify that system mode does not play translated audio into the captured endpoint.
6. Minimize while listening; verify the tray recording indicator and continued captions when reopened. Pause, resume, and Stop from the tray. Quit and verify the process and audio/network workers terminate.
7. Check idle and active CPU/RAM on the actual laptop, then test a longer session and device changes. Observe dropped-phrase counts under a temporary network slowdown.

No real-device test in this phase was authorized or performed. Do not treat mocked Qt or audio tests as evidence of live interpretation.

## Automated results

At the time of this report: desktop companion and bridge **82 passed**; backend **297 passed, 2 skipped**; frontend **198 passed**. TypeScript checking and the Vite production build passed. Python compilation, desktop `pip check`, and `git diff --check` passed. These checks use mocked audio and provider calls. The WebSocket client change also has regression tests for captions-only responses, detected-language metadata, and unavailable speech service handshakes.

## Remaining limitations

- Windows WASAPI loopback availability depends on the current audio driver and endpoint; enumeration is not stream-open verification. Endpoint indices can change. The user must refresh and explicitly restart after a device change.
- The capture source checks the device name and host API again before opening it, and optional local playback rechecks the output before each phrase. An index reassigned to another device is rejected rather than silently used.
- System audio is an endpoint mix, not isolated app audio. This phase does not implement per-app capture or meeting detection.
- The desktop worker is synchronous per phrase. A slow provider can fill its three-phrase queue; discarded phrases are counted and not replayed. Stop during an in-flight provider request closes the socket, but OS audio stream initialization may still take driver-dependent time to return.
- Local speech playback requires the existing Azure WAV service. There is no new TTS provider and no browser voice inside the companion. System capture deliberately remains captions-only.
- No overlay, global shortcut, auto-start, installer, or background recording without explicit Start was added.
