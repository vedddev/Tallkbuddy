# Phase 27 — UI polish and onboarding

## Scope

The existing Phase 24 design tokens, shell, navigation, and UI primitives remain the foundation. The authenticated shell now includes a searchable command palette and a first-time onboarding tour. The route content wrapper no longer uses a route key solely for animation, so the shell does not force an extra remount of an interpreter. Existing cards, buttons, dialogs, FAQ summaries, and palette options use short CSS transitions and retain the global reduced-motion rule.

The microphone and meeting workspaces already provide source and target language controls, Start/Pause/Resume/Stop, mute controls, measured audio activity, connection and playback state, finalized and interim captions, diagnostics, transcript export, and explicit Meeting Intelligence transfer. Their AudioWorklet, VAD, WebSocket, and speech queues were not changed in this phase. The activity meter is driven by the existing captured audio level, not decorative data. The existing capture callback limits activity updates to 100 ms intervals; route animation does not run for incoming captions.

## Command palette

`Ctrl+K` or `Cmd+K`, or the header Search button, opens the palette. It derives destinations and groups from `navigationSections`, with extra searchable keywords. Search ignores case. Arrow keys select commands, Enter navigates, Escape closes, and Tab stays within the native modal. Focus returns to the previous control when the palette closes. Navigation uses React Router, so the existing active-session navigation blocker still asks for confirmation before leaving an interpretation session. Selecting a command does not start capture or call an AI provider.

## Onboarding

The seven-step tour explains workspaces, language preferences, text translation, microphone permission, tab capture, history privacy, and Meeting Intelligence. It appears for an authenticated browser with no completion flag. Continue, Back, Skip, and Finish are available. Help and Settings provide Restart onboarding. Only the non-sensitive `talkbuddy-onboarding-complete` flag is saved in local storage. No audio permission, history opt-in, or provider request is made by the tour. The flag is browser-local, so a different account on the same browser may share the completion state.

## Verification

- Frontend unit tests: 180 passed across 32 files; focused shell and palette tests: 10 passed.
- TypeScript check: passed.
- Production Vite build: passed.
- `git diff --check`: passed (Git reported existing line-ending conversion warnings).
- Real browser visual review at mobile and desktop widths, dark/light/system themes, and real microphone audio: **NOT VERIFIED** in this run.

## Manual review checklist

1. Open a new authenticated browser profile and confirm the tour appears; complete or skip it, refresh, and restart it from Help and Settings.
2. At 360, 390, 768, 1024, 1440, and 1920 px, inspect each page for overflow and readable text in dark and light themes.
3. Use Ctrl+K/Cmd+K, type mixed-case keywords, move with arrows, open a destination, and confirm Escape restores focus.
4. During an active microphone or tab session, use the palette to leave. Cancel should keep capture running; confirm should invoke the existing cleanup flow.
5. Check reduced-motion mode, keyboard focus, mobile drawer, long multilingual captions, and actual audio activity.

## Limits

This phase does not establish real-device audio performance or visual QA. Existing browser and provider limitations remain unchanged. No backend or desktop bridge files were modified.
