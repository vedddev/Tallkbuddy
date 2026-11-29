# Phase 26 — Dedicated feature pages

## Scope and architecture

This phase adds authenticated, lazy-loaded routes for Meeting Intelligence, Personal Glossary, Diagnostics, Profile, and Help Center. It extends the existing History page. The embedded Meeting Intelligence, Diagnostics, and Settings glossary panels remain available at their legacy anchors. No backend API, database migration, provider, WebSocket contract, or audio processing code changed.

| Route | Data and behavior |
| --- | --- |
| `/meeting-intelligence` | Reuses `MeetingIntelligence` and Phase 22 summary/Q&A APIs. Explicitly transferred in-memory finalized captions, or the first 50 messages of a selected owned saved session. Saved-session list uses 20-item server pages. |
| `/history`, `/history/:sessionId` | Existing owned history API. List uses 20-item server pages; details use 50-message pages. Search, language, date, and sort controls apply only to the loaded page. Existing delete confirmation remains. TXT/PDF export is available for loaded saved messages; SRT requires speech timings that history does not store. |
| `/glossary` | Reuses `GlossarySettings` and existing CRUD APIs. Dedicated page adds a horizontally scrollable terminology table, accessible add/edit dialogs, local source/target filters, total count, and existing 50-item pagination. The embedded Settings editor still works. |
| `/diagnostics` | Displays the last privacy-safe in-memory browser-session report from the existing `LatencyDiagnostics` component. No capture, socket connection, or polling starts here. Shows measured caption/playback, STT, translation, TTS, WebSocket, audio, VAD, reconnection, provider, and meeting-intelligence figures when available. Missing durations remain unavailable. Local JSON/TXT export requires preview. |
| `/profile` | Read-only account data from the authenticated user and preferences from `/api/preferences`; links to Settings for supported edits. Theme is the existing local theme preference. |
| `/help` | Local searchable guides, category navigation, and accessible accordions. No AI request or invented support contact. |

The sidebar, account menu, dashboard quick actions, and safe post-login return-path allowlist point to the dedicated routes. Old `/workspace` redirects and embedded `#intelligence`, `#diagnostics`, `#glossary`, and `#account` anchors remain reachable. The matching dedicated item is highlighted for an old embedded anchor.

## Transcript transfer and privacy

The interpreter's **Prepare finalized transcript** action copies only finalized current-session entries into `FeatureMemoryContext`, then **Open Meeting Intelligence** navigates to the dedicated page. Data stays in React memory, never in localStorage, sessionStorage, a URL, or browser history state. The existing active-session navigation guard still asks before leaving; cancelling keeps capture running. Confirming unmounts the interpreter and runs its existing audio and WebSocket cleanup. A generated report or answer also triggers a leave confirmation. Temporary transcript data is cleared by explicit reset, logout/account change, or page reload. Reports and Q&A are never persisted automatically.

The saved-session source uses the existing authenticated history endpoints. History saving being turned off prevents future opt-in but does not delete previously saved sessions. The API is responsible for ownership checks. Saved messages have creation timestamps, but no precise speech start/end; the UI marks those timings unavailable. If a saved session exceeds 50 messages, the report marks coverage incomplete rather than silently claiming full coverage. The dedicated page sends transcript text to Groq only when the user clicks Generate Summary or Ask.

Diagnostics exports use a fixed whitelist of numeric timings, counters, browser capability flags, and sanitized error categories. They exclude transcripts, audio, account identifiers, device IDs, cookies, API keys, and provider credentials. Figures describe one browser session, not all backend processes or users. The page does not access private backend system endpoints.

## Verification

- Frontend: **176 passed** across 31 files after the Phase 26 changes. Tests cover protected routes and deep links, empty Meeting Intelligence state, bounded saved transcript loading, unsaved-report navigation, transcript transfer and account isolation, glossary table/filter/dialog errors, Help search, local history date filters, private diagnostics preview/reset, old anchor highlighting, active interpretation cleanup, and existing interpreter regressions.
- Backend: **286 passed, 2 skipped** from `backend/` with a dummy Groq key. One existing Starlette/httpx deprecation warning. No live provider requests were used.
- Desktop bridge: **51 passed** using its own virtual environment.
- TypeScript type check and Vite production build: passed. `git diff --check`: run before final delivery.
- Chrome 158 headless software-rendering inspection used **mocked account/API data**. All six dedicated routes rendered at 360, 390, 768, 1024, 1440, and 1920 CSS pixels with no document horizontal overflow. Mobile dark and desktop light screenshots were inspected. The Help category list was changed to a mobile select after this inspection. This does not verify real-account data or provider behavior.

## Manual checks still needed

1. Sign in with a real account and open every new route in both light and dark themes.
2. Interpret real microphone and shared-tab speech, then explicitly prepare a finalized transcript and open Meeting Intelligence. Cancel navigation once and confirm capture continues; confirm navigation once and verify capture and playback stop.
3. Generate a report, ask a question, switch transcripts, and verify the unsaved-content warnings and exports.
4. Review a real saved session with more than 50 messages; confirm incomplete coverage and untimed SRT behavior.
5. Test glossary add/edit/delete and duplicate errors with an actual account, plus History deletion and Settings preference changes.
6. Inspect the diagnostics preview and exports for privacy on a real browser session.

## Known limitations

- History and glossary filters are local to the currently loaded server page. The history API has no translation-mode field or server-side filtering, so no mode filter is shown.
- The dedicated Meeting Intelligence page loads at most 50 messages from a saved session. Longer sessions are explicitly marked incomplete. Reports and answers are memory-only and are lost after navigation or reload.
- Dedicated Diagnostics shows the last observed in-memory snapshot, not live process metrics. A page reload removes it. Provider token usage and system-wide performance are unavailable to ordinary users.
- Screenshots used mocked API responses; real browser audio, account data, and AI provider behavior were not manually verified in this phase.
