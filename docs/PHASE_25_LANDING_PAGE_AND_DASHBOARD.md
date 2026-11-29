# Phase 25 — Landing page and user dashboard

## Scope and files

Phase 25 extends the Phase 24 React, TypeScript, Vite, Tailwind, and Lucide frontend. It adds a public product page and an authenticated dashboard while keeping the existing application shell, theme context, auth cookies, API client, WebSocket protocol, audio pipeline, and feature pages. No backend, desktop bridge, database, or migration files changed.

Created: `frontend/public/favicon.svg`, `frontend/public/robots.txt`, `frontend/src/lib/safeReturn.ts`, focused landing and return-path tests, and this report. Updated: `frontend/index.html`, `frontend/src/App.tsx`, `frontend/src/components/AppShell.tsx`, `frontend/src/components/navigation/items.ts`, `frontend/src/pages/AuthPage.tsx`, `frontend/src/pages/LandingPage.tsx`, `frontend/src/pages/OverviewPage.tsx`, `frontend/src/styles.css`, and related navigation/dashboard tests.

## Public landing page (`/`)

The page has working Features, How It Works, Languages, and FAQ anchors, plus mobile navigation that closes on selection or Escape. Its headline, CTAs, and authentication links lead to existing routes. An authenticated visitor sees **Open Workspace**. The demonstration shows a labeled, illustrative English-to-Hindi phrase and a CSS waveform. It never requests microphone permission, opens a WebSocket, or calls an AI provider.

The feature, use-case, privacy, and FAQ copy describes implemented behavior: microphone and permitted tab capture, text translation, source-language detection, captions, local voice playback where available, glossary, meeting summaries and Q&A, history opt-in, and exports. It does not claim external meeting-app broadcasting. Language cards come from `shared/languages.json` via `apiLanguages`. They distinguish enabled text translation, a configured STT language code, and device/provider-dependent speech voices; they do not claim every speech path was live-verified.

The footer links to existing project documentation, the on-page privacy explanation, and FAQ. No contact address, testimonial, usage count, or legal URL was invented. A small SVG favicon uses the existing TalkBuddy audio mark and theme colors.

## Authenticated dashboard (`/dashboard`)

The dashboard uses the Phase 24 shell and authenticated user context. It shows the user's first name when present and otherwise a generic greeting. Start Microphone and Start Meeting navigate to their existing workspaces; they do not start capture. Eight quick actions link to existing routes or sections. The Getting Started links are suggestions, not completion claims.

Data sources are deliberately limited:

| Display | Existing source | Behavior |
| --- | --- | --- |
| Greeting | `AuthContext.user.name` | Generic fallback when absent |
| Language and history preferences | `GET /api/preferences` | Loading, unavailable, and saved-value states |
| Recent saved sessions and count | `GET /api/history?offset=0&limit=5&order=newest` | Requested only after preferences confirm history saving is enabled; uses user-scoped `items` and `total` |
| API reachability | `GET /api/health` | Described as liveness only, not database or AI-provider health |
| Theme preference | `ThemeContext` | Local UI preference only |

The existing session-list response does not include a reliable microphone/tab/text mode field, so the dashboard does not invent one. It displays source/target languages, date, and available title without requesting message bodies. When history saving is off or preferences are unavailable, recent activity stays hidden. No database table or analytics endpoint was added.

## Routes and authentication

`/dashboard` is the preferred authenticated entry point. `/overview` redirects to it. `/workspace`, `/workspace#meeting`, and `/workspace#translate` retain their Phase 24 behavior. Protected deep links redirect a signed-out user to Login with a local return path. `safeReturnPath` permits only implemented same-origin workspace destinations and rejects protocol-relative, external, malformed, and unsupported paths. Registration carries that destination through to Login. Login and an already authenticated visit to Login return to the validated destination or `/dashboard`.

The Phase 24 route blocker remains in the shared shell. Dashboard and public-site navigation during active interpretation require confirmation. Cancelling preserves capture; confirming triggers the existing component cleanup. The profile menu has a working Public site link. No transcript or authentication data is placed in localStorage.

## Design, metadata, and performance

The page uses existing dark, light, and system theme tokens, Inter fallbacks, panels, focus rings, and reduced-motion behavior. The waveform is CSS-only and decorative. The page has responsive grids and native, keyboard-accessible FAQ `<details>` elements. No new runtime dependency or external asset loader was added.

Static `index.html` includes a landing title, description, Open Graph title/description, and favicon. Client route metadata switches private/auth routes to a workspace title and `noindex,nofollow`. `robots.txt` disallows crawling known authenticated and auth paths. Because a static SPA host serves the same HTML shell for deep links before JavaScript runs, strict crawler-specific metadata for those paths still requires deployment-level response headers or route-aware rendering; this phase does not claim server-side SEO isolation.

The production build remains split for the existing meeting, history, settings, and legacy workspace routes. The main JS chunk is about 90.92 kB gzip in this build; no provider request or polling was added to the landing page or dashboard.

## Automated verification

| Check | Result |
| --- | --- |
| Frontend Vitest | 160 passed, 29 test files |
| TypeScript typecheck | passed |
| Frontend production build | passed |
| Backend pytest | 286 passed, 2 skipped; one Starlette/httpx deprecation warning |
| Desktop bridge pytest | 51 passed |
| Git diff whitespace check | passed; Git printed line-ending conversion notices on Windows |

New and updated tests cover public access, navigation and FAQ, CTAs, authenticated and unauthenticated dashboard routing, safe return paths, legacy URLs, quick actions, user preferences, history on/off and failures, theme selection, and navigation confirmation/cleanup. All API calls in frontend tests are mocked. Automated tests did not use a real microphone, provider, or database.

## Browser verification

Chrome 158 headless initially failed with the same GPU initialization issue seen in Phase 24. A local, temporary Chrome DevTools Protocol run with software-rendering flags then produced real browser screenshots. The public landing page was rendered at actual 360, 390, 768, 1024, 1440, and 1920 px viewport widths; `document.documentElement.scrollWidth` was no greater than `window.innerWidth` at each width. The dark and light 360 px and 1440 px landing screenshots were visually inspected. The dashboard was rendered at 360 px dark, 768 px light, and 1440 px dark/light using browser-only mocked API responses; no horizontal overflow was measured and the 360 px dark and 1440 px light screenshots were visually inspected. This verifies layout for those states, not a live account, backend response, provider, or audio session. The backend was not running for this visual check; the temporary screenshots were kept outside the repository.

### Manual follow-up checklist

- At 360, 390, 768, 1024, 1440, and 1920 px, check every landing section, mobile menu, FAQ, CTA, and footer in dark and light themes.
- With a real test account, verify registration, direct `/dashboard` sign-in return, logout, and `/overview` redirect.
- With history disabled and enabled, compare the dashboard with real user-scoped sessions and preferences; check API error/retry states.
- Start microphone or tab interpretation, then try Dashboard and Public site navigation. Cancel once, then confirm; verify capture, WebSocket, and playback cleanup.
- Confirm no horizontal overflow with long names, session titles, and native language labels.

## Remaining limitations

- Dashboard session mode is unavailable from the existing history list contract; it is omitted.
- Browser layout was inspected with mocked dashboard data. Real authentication, history data, audio, and meeting behavior were not manually verified in this phase.
- Landing metadata for direct private SPA URLs needs deployment-level headers or route-aware rendering for strict pre-hydration SEO behavior.
- Browser voice availability, speech quality, and provider performance remain device- and configuration-dependent.
