# Phase 24 — Frontend architecture and design system

## Scope and architecture

Phase 24 extends the existing React, TypeScript, Vite, Tailwind, and Lucide frontend. The authenticated routes now share one persistent `PrivateLayout` with an `AppShell`, `Outlet`, and a route-level navigation guard. The public landing and authentication routes remain outside that shell. Existing API, authentication, WebSocket, audio, translation, history, glossary, diagnostics, and meeting intelligence logic remains in its existing modules. Larger routes load lazily; audio processing does not run in the shell.

Relevant structure:

```text
frontend/src/
  App.tsx
  components/
    AppShell.tsx
    navigation/items.ts
    ui/Primitives.tsx
    ui/Controls.tsx
    ui/index.ts
  contexts/
    AuthContext.tsx
    NavigationSafetyContext.tsx
    ThemeContext.tsx
  pages/
  lib/
  test/
  styles.css
```

No backend or database files or migrations changed.

Created: `components/navigation/items.ts`, `components/ui/Controls.tsx`, `components/ui/index.ts`, `contexts/NavigationSafetyContext.tsx`, and this report. Updated: `App.tsx`, `index.html`, `styles.css`, `tailwind.config.js`, `AppShell.tsx`, the theme context, the existing UI primitives, the meeting/diagnostics components, the meeting/legacy/settings pages, and focused frontend tests.

## Design system

`styles.css` defines semantic colors, control heights, radii, focus rings, shadows, and motion durations. The dark palette uses canvas `#0F0F15`, surface `#181820`, raised surface `#20202A`, border `#262631`, primary `#8B5CF6`, accent `#A78BFA`, foreground `#F4F4F5`, and muted text `#A1A1AA`. Light tokens retain contrasting surfaces and text. Inter remains the preferred font with system fallbacks. Motion is limited to brief CSS transitions and is reduced when the user requests reduced motion.

`components/ui/Primitives.tsx` retains Button, Input, Select, Card, StatusIndicator, Tooltip, Dialog, ToastRegion, LoadingState, EmptyState, and ErrorMessage. `components/ui/Controls.tsx` adds IconButton, Textarea, SearchInput, Badge, Toggle, Checkbox, Skeleton, Spinner, Alert, ErrorState, SectionHeader, PageHeader alias, Modal alias, ConfirmDialog, Tabs, and Dropdown. Controls use native labels, disabled states, focus styles, and keyboard behavior where applicable. The top bar uses the shared Dropdown for theme selection.

## Themes

Theme preference can be Dark, Light, or System. Dark remains the default for a first visit. The chosen non-sensitive preference is stored as `talkbuddy-theme` in localStorage; no credentials or transcript content is stored there. An inline script in `index.html` applies the saved theme before CSS paints to reduce theme flashing. The theme context follows system color changes when System is selected. The top bar and Settings both expose the choices.

## Shell and navigation

The shell has a sticky desktop sidebar, collapsible icon-only mode, compact top bar, and mobile drawer. Sidebar collapse is stored locally. The main header stays in normal document flow and uses the document's primary scrollbar. The drawer supports Escape and keyboard focus containment. The top bar shows the current route, actual authenticated account details, theme control, and sign-out action.

Navigation only points to implemented routes or existing sections:

| Section | Destination |
| --- | --- |
| Dashboard | `/overview` |
| Text Translator | `/translate` |
| Microphone | `/microphone` |
| Live Meeting | `/meeting` |
| Meeting Intelligence | `/meeting#intelligence` |
| Translation History | `/history` |
| Personal Glossary | `/settings#glossary` |
| Diagnostics | `/meeting#diagnostics`, or `/microphone#diagnostics` while using the microphone workspace |
| Settings | `/settings` |
| Profile | `/settings#account` |

The account section also has a working Sign out button. `/workspace`, `/workspace#translate`, and `/workspace#meeting` remain supported. Hash destinations expand or scroll to their existing panels. The shell does not present a Help Center link because no Help Center route exists yet.

## Active interpretation and privacy

Microphone, tab-audio, and legacy workspace pages register their active state with `NavigationSafetyContext`. A path change while interpretation is active opens a confirmation dialog. Cancel keeps the session active; confirm allows route unmount, which invokes the existing capture, WebSocket, and playback cleanup. Browser reload or tab close invokes the browser's native before-unload warning. In-memory captions and reports are not persisted by this guard. It does not change history consent behavior.

## Responsive and accessibility behavior

The sidebar becomes a drawer below the desktop breakpoint. Flex and grid children use constrained widths, and the document remains the primary scroll area. Dialogs use the existing native `<dialog>` focus behavior. Navigation links have active state labels and collapsed titles. Icon buttons have accessible names; controls use labels and visible focus outlines. Reduced-motion preference suppresses decorative animation.

Manual visual checks remain necessary at 360, 768, 1024, and 1440 px, including dark/light/system themes, long multilingual captions, all shell destinations, mobile drawer focus, and active-session exit confirmation. Chrome and Edge headless screenshot attempts in this environment exited with a GPU process failure, so layout and real audio were **not visually verified** here. Automated DOM tests do not prove real-device behavior.

## Automated verification

Run from `frontend/`: `npm test -- --silent`, `npm run typecheck`, and `npm run build`. Run from `backend/`: `.venv\Scripts\python.exe -m pytest -q` (without a dedicated test database, opt-in PostgreSQL integration tests skip). Run from `desktop_bridge/`: `.venv\Scripts\python.exe -m pytest -q tests`.

Phase 24 results on Windows:

The Vitest setup includes a test-only `Request` compatibility shim because Node's `Request` rejects jsdom's `AbortSignal` during React Router data navigation. This is not included in the browser bundle.

| Check | Result |
| --- | --- |
| Frontend Vitest | 147 passed |
| TypeScript | passed |
| Frontend production build | passed |
| Backend pytest | 286 passed, 2 skipped; 1 Starlette/httpx deprecation warning |
| Desktop bridge pytest | 51 passed |
| `git diff --check` | no whitespace errors; Git reported LF/CRLF conversion notices |

## Known limits

- No new dashboard, landing, or dedicated feature page was created; those remain later-phase work.
- Hash destinations reuse existing sections rather than separate routes. Browser history navigation between sections should be checked manually.
- The native before-unload message is controlled by the browser and cannot be customized.
- Real browser layout, microphone capture, tab audio, translation, and playback were not verified during this phase.
