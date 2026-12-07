# Floating audio widget verification

The native desktop companion shares one interpretation session with the main window and tray. Its compact pill is 280 × 56 Qt logical pixels. The expanded view contains source and target selectors, settings, copy/clear controls, and finalized captions. The audio bars use the capture worker's measured input level; they clear on pause, stop, and playback suppression. Playback is shown as **Speaking** only when the playback-start callback fires. No output-level meter is shown because translated playback amplitude is not measured. The current WebSocket contract does not expose a separate STT-versus-translation progress event, so **Working** covers both stages rather than implying a measured translation stage.

The widget is a frameless Qt tool window with focus activation disabled, an optional always-on-top flag, a small shadow, and dark/light colors. Qt screen geometry is used in logical coordinates; drag positions are clamped to the nearest available monitor. Caption text remains in bounded memory. System audio uses the existing WASAPI endpoint loopback source, which can include sound from multiple applications; it is captions-only. Starting capture still requires explicit action, authentication, and the existing system-audio consent prompt. No browser tab-sharing security indicator is changed.

Default Windows shortcuts use `RegisterHotKey`: Ctrl+Shift+Space starts or stops after a previous explicit Start in the current app run; Ctrl+Shift+P pauses/resumes; Ctrl+Shift+T expands/collapses captions; Ctrl+Shift+B opens the main window; Ctrl+Shift+X stops immediately; Ctrl+Shift+E shows/hides the widget. All are configurable or disableable in desktop Settings. Hiding the widget during capture leaves the tray recording indicator visible. Shortcuts are unregistered on quit.

## Real Windows checks — NOT VERIFIED

1. Launch the companion with `./desktop_bridge/.venv/Scripts/python.exe -m desktop_companion`, sign in, and confirm the idle pill appears at the bottom center without recording.
2. Check compact/expanded layout and drag behavior on each monitor and DPI scale in dark and light themes. Check mouse selection of source and target in the expanded panel.
3. Select a physical microphone and explicitly start a non-sensitive Hindi or Marathi interpretation test. Confirm actual level bars, finalized captions, pause/resume/stop, and cleanup.
4. Select system audio, accept the consent prompt, play non-sensitive spoken YouTube audio through the chosen Windows endpoint, and confirm captions with no translated output routed back into loopback.
5. Minimize the main window, use the tray and all six shortcuts, then quit. Confirm the capture worker, socket, and hotkeys terminate.

Offscreen Qt tests cover widget bounds, state and stage labels, measured level updates, selection synchronization, caption limits, position clamping, and shortcut registration. Offscreen rendering does not establish real Windows appearance or audio behavior. No provider call or microphone capture was initiated for this change.
