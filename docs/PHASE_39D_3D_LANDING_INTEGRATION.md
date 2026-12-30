# Phase 39D — interactive 3D landing integration

## Scope and implementation

The public `/` route now renders the standalone TalkBuddy interactive website inside the existing React Router application. The implementation lives in `frontend/src/pages/immersive/`; `talkbuddy-intro/` remains a separate, untouched project. The previous landing page is retained as `frontend/src/pages/LegacyLandingPage.tsx` for a straightforward rollback. No backend, database, authentication, translation, or private beta invitation code was changed.

The new landing retains the black and violet design, particle waveform, scroll-driven scene, interactive globe, local simulated translation example, and product showcase. It uses the site's six-bar waveform mark. Public CTAs lead signed-out visitors to `/login` and signed-in visitors to `/dashboard`. Documentation uses `/docs`; Features and How It Works use working in-page anchors. No landing interaction starts audio capture, a WebSocket, or a provider request. Registration remains subject to the existing invitation controls.

The `/` page and its stylesheet are lazy loaded. `Scene.tsx` is loaded only when the landing route mounts and WebGL is available; a static scene remains when WebGL is absent or lost. The canvas suspends rendering when off screen or the tab is hidden, reduces its pixel ratio on small screens, and uses demand rendering under reduced motion. A local PostCSS script scopes the standalone stylesheet to `.intro-site` so its generic selectors do not alter workspace pages. Existing Vercel SPA and `/api` proxy rules were not changed.

## Files changed

- `frontend/src/App.tsx`, `frontend/src/pages/DocumentationPage.tsx`: public route, metadata, documentation link.
- `frontend/src/pages/immersive/{ImmersiveLandingPage,Scene,BrandMark}.tsx`, `intro-source.css`, `intro.css`: integrated site, scene, and scoped styles.
- `frontend/src/pages/LegacyLandingPage.tsx`: recoverable previous landing.
- `frontend/scripts/{scope-intro-css,landing-browser-check}.mjs`: CSS scoping and browser checks.
- `frontend/package.json`, `frontend/package-lock.json`, `.gitignore`: dependencies, browser-check command, ignored local previews.
- Landing, documentation, navigation, and route test files under `frontend/src/test/`.
- This report and four reviewed screenshots under `docs/ui-review/phase39d/`.

The standalone `talkbuddy-intro/` directory is still untracked and was not modified by this integration. It must be reviewed separately before any later commit.

## Dependency and bundle review

Added pinned versions: `@react-three/fiber` 8.18.0, `@react-three/drei` 9.122.0, `three` 0.170.0, `gsap` 3.12.5, and development types `@types/three` 0.170.0. Existing React, Router, Vite, and test dependencies remain in place.

The pre-integration `dist` artifact available in the workspace had a main JavaScript bundle of 348,472 bytes (108.47 KB gzip). The freshly built integrated main bundle is 327.14 KB (103.50 KB gzip). These are artifacts from different build times, so the comparison indicates direction rather than an exact controlled benchmark. The new landing route is 128.48 KB (49.85 KB gzip), its CSS is 19.34 KB (4.69 KB gzip), and the separately loaded 3D scene is 861.70 KB (232.82 KB gzip). Vite still reports a chunk over 500 KB. Auth and workspace routes do not eagerly load the scene; the direct login browser check confirmed no 3D modules in that route's loaded resources.

## Verification performed locally

| Check | Result |
| --- | --- |
| Frontend tests, `npm run test -- --maxWorkers=2` | PASS — 241 tests, 46 files |
| TypeScript, `npm run typecheck` | PASS |
| Production build, `npm run build` | PASS, with the 3D chunk warning above |
| Backend pytest | PASS — 335 passed, 2 skipped |
| Desktop and bridge pytest | PASS — 146 passed |
| `npm audit --audit-level=high` | PASS — 0 vulnerabilities |
| Backend installed-package `pip-audit` | PASS — no known vulnerabilities |
| Pinned Windows desktop package `pip-audit` | PASS — no known vulnerabilities in the package requirements |
| `git diff --check` | PASS — line-ending notices only |
| `npm ci` from the integration lockfile | PASS — 318 packages installed, 0 vulnerabilities |
| Browser interactions, WebGL enabled and disabled | PASS in local headless Chrome using a mocked signed-out `/api/auth/me` response |
| Hosted Vercel build, real account flow, physical audio | NOT VERIFIED in this phase |

The browser run checked 390, 768, 1280, 1440, and 1920px widths: no document overflow, hero column separation, section heading visibility, and heading-to-description spacing. It also checked anchor navigation, mobile menu, example language selection and swap, product tabs, documentation direct URL and refresh, `/login`, signed-out `/dashboard` redirect, reduced motion, off-screen pause/resume, and WebGL context-loss fallback. The WebGL renderer reported Intel UHD Graphics 630 through ANGLE/Direct3D11. A 2-second `requestAnimationFrame` cadence sample measured 60.5 callbacks/s; this is **not** a GPU frame-time or low-end-device performance benchmark. The browser's JavaScript heap after desktop interactions was approximately 19.0 MB with WebGL and 7.5 MB without WebGL; these are single-session headless samples, not sustained-memory results.

The full frontend run initially exposed a route assertion that waited only the default 1 second for the new lazy page; its 5-second wait now tests the same rendered destination and the focused and complete suites pass. The first overloaded run also saw Vitest worker startup errors; the subsequent idle two-worker run passed. No test was skipped or removed.

## Screenshot review

The previous landing screenshots are in `docs/ui-review/phase37/landing-1440-dark.png` and `landing-360-dark.png`. New local browser screenshots are [desktop hero](ui-review/phase39d/hero-1440.png), [mobile hero](ui-review/phase39d/hero-390.png), [interactive globe](ui-review/phase39d/interactive-globe.png), and [tablet showcase](ui-review/phase39d/showcase-768.png). The new screenshots show public marketing content only; browser authentication was mocked as signed out. They do not demonstrate a live account or hosted deployment.

## Deployment and rollback

No deployment was made. Existing `frontend/vercel.json` still rewrites `/api/:path*` to Render, serves `index.html` for SPA routes, and sends the private-stage `X-Robots-Tag` noindex header. Before deployment, review the untracked standalone project separately, run the hosted Vercel build, and repeat the route and WebGL checks on the actual staging origin. If the public page must be rolled back, point the `/` route in `frontend/src/App.tsx` to the preserved `LegacyLandingPage` export and remove only the immersive imports/dependencies after verifying no remaining uses.

## Phase 39D.1 — final integration review and staging preparation

The reviewed change set contains only the public landing integration, its route and documentation link updates, tests, dependency lockfile, CSS scoping and browser-check scripts, the preserved legacy page, this report, and four reviewed public screenshots. `talkbuddy-intro/` remains untracked and is excluded from the integration commit. `frontend/dist/`, local browser profiles and preview captures are ignored. No environment file, database, virtual environment, log, provider credential, or generated binary is part of the reviewed change set. The four selected screenshots contain only public landing artwork and copy.

A temporary source-map build was used to inspect the 861.70 KB minified / 232.82 KB gzip scene chunk. Its source map lists approximately 1.34 MB of unminified Three.js sources, 101 KB of React Three Fiber sources, 16 KB of Drei sources (the used `Html` and `RoundedBox` helpers), and 19 KB of TalkBuddy scene source. Source-map lengths are **not** a breakdown of the final compressed bytes. The main cause is the required Three.js rendering stack, rather than large application assets or textures. Splitting that vendor code into another chunk would not lower total first-visit transfer, so this review retains the existing visual quality and route-level lazy loading. The production scene is downloaded on `/` only when WebGL is available; local browser checks confirmed that direct `/login` and a mocked authenticated `/dashboard` loaded no immersive source or Three.js dependency resources. No 3D dependency is imported by protected page modules.

The clean `npm ci` reproduced the dependency tree and found zero vulnerabilities. npm warned that transitive `whatwg-encoding` and `three-mesh-bvh` packages are deprecated; neither warning blocked installation. npm also reported a blocked `esbuild` install script in this local npm configuration; subsequent typecheck, tests and production build are the functional gate. No new dependency was added to address a warning without a confirmed problem.

`frontend/vercel.json` and its configuration tests remain unchanged: `/api/:path*` reaches the existing Render backend, SPA paths resolve to `index.html`, and the noindex header remains. `VITE_WS_ORIGIN` and direct WSS behavior remain as before. The checked-in Render blueprint has `autoDeployTrigger: off`; the actual Render dashboard setting is not available for this review. The previous staging commit `e3f9e53cf86b15041dab6faf6f4e60e9fb6b13ef` has a successful **Vercel** deployment status on GitHub, which is evidence that this branch is connected to automatic Vercel deployment. Its nine reported checks completed successfully, including backend, frontend, desktop, and Docker jobs. The new integration commit is `55798c2a0f690e916331fcb28958e437d5a44762`; it exists **locally only**. Pushing is **on hold pending explicit approval** because a push may deploy the new public landing page. GitHub Actions and Vercel results for the new commit are **NOT VERIFIED** until that approved push occurs.

For an approved staging rollout: set the Vercel project root to `frontend/`, install with `npm ci`, build with `npm run build`, keep the existing public `VITE_WS_ORIGIN`, and retain the current `vercel.json` rewrites. Keep Render's production `AUTH_REGISTRATION_ENABLED=false` and default `BETA_INVITES_ENABLED=false`; confirm the actual hosted values before promotion. Verify `/`, `/docs`, direct refresh, `/login`, authenticated `/dashboard`, WebGL fallback, noindex, and the existing session and WSS flows on the staging origin. No schema migration is needed. To roll back the hosted frontend, promote the preceding known-good Vercel deployment or revert the integration commit and redeploy; the backend and database remain unchanged. Do not promote a private-beta build to public production.

## Remaining limitations and release status

- The 3D scene chunk remains large and needs device-level performance review, especially on GTX 1050 Ti class hardware and mobile GPUs.
- The local browser test used a mocked signed-out auth response. Authenticated landing CTA behavior has automated component coverage, but no real-account browser verification in this phase.
- Local Vite direct-route behavior passed; hosted Vercel behavior was not tested or deployed.
- Phase 39B and 39C release gates remain pending. This integration does not make TalkBuddy production-ready.

## Phase 39D.2 — hosted verification (2026-12-17)

The approved commits `55798c2a0f690e916331fcb28958e437d5a44762` and `557306b5bf5c5558d7c7b75ebba9c8322f4cf687` were pushed to `feature/phase38-staging`. Both [push CI run 50053399956](https://github.com/vedddev/Tallkbuddy/actions/runs/50053399956) and [pull request CI run 50053413444](https://github.com/vedddev/Tallkbuddy/actions/runs/50053413444) completed successfully. Each reports passing backend, frontend, desktop-regression, and docker-build jobs. The GitHub Vercel status attached to `557306b` is successful and links to [deployment Co6EtPskd2HRmNufJtHpvTnzrF3a](https://vercel.com/vedantshelake28-6045s-projects/tallkbuddy/Co6EtPskd2HRmNufJtHpvTnzrF3a). The public `tallkbuddy.vercel.app` alias serves the new bundle (`index-DRFwbOsp.js`), which references the lazy `ImmersiveLandingPage-NpaRyShy.js` chunk and contains the new landing route. This confirms the new frontend is live at the requested alias; the deployment status is tied to the pushed commit SHA. No merge or release publication occurred.

| Hosted check | Result | Evidence and limit |
| --- | --- | --- |
| `/`, `/docs`, `/login`, `/register`, and direct `/dashboard` HTTP routes | PASS | Vercel returned HTTP 200 SPA responses; browser checks verified rendered landing, docs, login, and signed-out dashboard redirect. `/register` was not used to create an account. |
| Navigation and simulated example | PASS | Headless Chrome followed in-page anchors, opened and closed the mobile menu, changed example languages, swapped them, and changed product tabs. No provider call was made. |
| Responsive layouts | PASS | Hosted browser checks at 390, 768, 1280, 1440, and 1920px found no horizontal overflow or overlapping hero columns. Hosted screenshots remain in ignored `frontend/previews/`; the 1440px hero, 390px hero, and globe images were visually inspected. |
| WebGL and fallback | PASS | The hosted canvas rendered on Intel UHD Graphics 630 through ANGLE/Direct3D11; disabled WebGL rendered the static fallback. Context loss switched to fallback. Reduced motion retained content and the off-screen scene paused and resumed. The 60.5 callback/s `requestAnimationFrame` sample is not a GPU performance benchmark. |
| 3D load isolation | PASS | Direct `/login` and a **mocked authenticated** `/dashboard` loaded no immersive page or Three.js resources. A real signed-in browser session was not used. |
| API proxy and backend liveness | PASS | `/api/health/live` returned 200 through Vercel and directly from Render. Unauthenticated `/api/auth/me`, history, glossary, preferences, and session diagnostics returned 401. |
| Database readiness | PASS on final repeat; transient failure observed | Both proxy and direct `/api/health/ready` initially returned sanitized 503 `Database unavailable`, then returned 200 after the deployment settled. Without Render or Neon logs the exact transient cause is unknown. A sustained readiness check and real authenticated API workflow remain necessary. |
| Hosted login, registration policy, and beta invitations | NOT VERIFIED | No account credentials were used and no new account was created. The checked-in Render blueprint keeps public registration off and the application default keeps invitations off; actual hosted environment values were not changed or inspected. An empty registration request returned body-validation 422 and does not establish whether registration is enabled. |
| Render redeployment | NOT VERIFIED | The checked-in Render blueprint has `autoDeployTrigger: off` and no Render status appeared among the commit's GitHub statuses. Direct Render liveness and readiness recovered, but Render dashboard deployment history was not available, so an unexpected redeploy cannot be conclusively ruled out. |

The first hosted browser attempt failed one simulated Japanese-text assertion because copying the test script through PowerShell changed its UTF-8 text. A UTF-8-preserving temporary copy passed all checks in WebGL-disabled and WebGL-enabled modes. The deployed application and committed test script were not changed. The static `index.html` still contains the previous pre-hydration title; React updates the title after loading. This is a metadata follow-up, not a route failure, and the site remains private-stage noindex.

This hosted verification update is local and has **not** been pushed. Pushing a documentation-only follow-up would trigger another automatic Vercel deployment, so it requires a separate review and approval. Phase 39B/39C gates and real-account, audio, and sustained performance checks remain open.

## Phase 39D.4 — final landing release preparation (2026-12-18)

The hero now renders the existing violet waveform in a dedicated Three.js canvas inside its right column. Its camera frames the actual particle target bounds with allowances for shader motion and pointer rotation. This removes the prior viewport-coordinate projection and shared camera offsets that could displace the waveform. The waveform geometry, language globe, navigation, authentication, backend, and private beta controls were not changed for this positioning fix. The hero particle opacity increased from 0.92 to 1 for a modest brightness lift; no color or geometry values changed in this final adjustment.

Local headless Chrome screenshots were inspected at 390, 1280, 1440, and 1920px at initial load and after approximately 2, 5, and 10 seconds. The waveform stayed within the hero visual, clear of the navigation and headline; pointer movement, resizing, and scrolling away and back did not displace it. WebGL-disabled fallback, reduced motion, scene suspension, section navigation, globe labels and controls, documentation routing, and protected-route 3D load isolation passed the browser script. These are local browser checks with mocked authentication, not hosted or physical-device verification. Screenshots remain in the ignored `frontend/previews/redesign-after/` directory for local review and are not included in the commit.

| Final local check | Result |
| --- | --- |
| Backend pytest | 335 passed, 2 skipped |
| Desktop and bridge pytest | 146 passed |
| Frontend Vitest, two workers | 241 passed |
| TypeScript and production build | PASS |
| npm audit | 0 vulnerabilities |
| Installed backend pip-audit | No known vulnerabilities |
| Pinned desktop package pip-audit | No known vulnerabilities |
| pip check, backend and desktop environments | No broken requirements |
| Local WebGL and fallback browser checks | PASS |
| Git whitespace check | PASS |

The final production build reports a lazy Three.js scene chunk of 859.71 kB minified and 232.59 kB gzip; the existing large-chunk warning remains. The scene is loaded only for the public landing route. No new dependency, migration, environment variable, credential, or backend change was introduced. `talkbuddy-intro/` remains a separate untracked project and is excluded from the reviewed commit. `render.yaml` still configures `AUTH_REGISTRATION_ENABLED=false`; the backend default keeps beta invitations disabled. Hosted environment values were not inspected or changed.

The changes are prepared for a reviewed commit on `feature/phase38-staging`. Pushing is a separate approval gate because this branch has previously triggered Vercel deployment. Hosted CI and deployed visual checks for the new revision remain **NOT VERIFIED** until an approved push. The existing rollback procedure above remains valid. Landing-page development should be frozen only after hosted verification succeeds; Phase 39B/39C and real translation release gates remain open.

## Phase 39D.5 — landing redesign (2026-12-28)

Committed as `29d365b` and deployed to staging. It replaces the layout described in the sections above; the route, sign-in links and page metadata are unchanged.

- **Scene:** a 3D laptop shows a video call with the Windows caption window on it. Scrolling moves the camera from the hero to a close view while three steps explain listening, waiting for a phrase, and reading both versions.
- **Caption window:** the `captions-*.webp` images are renders of the real `FloatingCaptions` widget with example text. Render them again if the widget's appearance changes. The call behind it is drawn in `callScreen.ts` and is fictional.
- **Languages:** the example lists exactly the languages in `shared/languages.json`. Its sentences are fixed text, not live translations, and have not been reviewed by native speakers.
- **Copy:** the page says that accounts are by invitation, that AI providers process speech, and that there is no public Windows installer. Update these lines in `ImmersiveLandingPage.tsx` when they change.
- **Rendering:** frames are drawn only when something moves, and never off screen. Reduced motion holds still poses. Without WebGL, the same call is drawn flat.
- **Dependencies:** `gsap` and `@react-three/drei` were removed. Nothing was added. The CSS scoping script is gone because `landing.css` uses its own class names.
- **Font:** Instrument Sans (SIL Open Font License, included).

| Size | 39D.4 | 39D.5 |
| --- | --- | --- |
| 3D scene, gzip | 232.59 kB | 225.35 kB |
| Landing page script, gzip | about 50 kB | 7.15 kB |
| New font and images | none | 29 kB and 158 kB |

Local checks: 244 frontend tests, TypeScript and the production build passed. The browser check passed with WebGL (Intel UHD Graphics 630) and without it, at seven widths from 360 to 1920 px. Performance on a GTX 1050 Ti or a phone is **NOT VERIFIED**.

The `parse5` advisory that failed CI on this commit was fixed by updating `jsdom` in `4809ef6`.

## Phase 39D.6 — landing visual redesign (2026-12-30)

Released to staging from `feature/phase38-staging`. The wording, links, sign-in behavior and dependencies are unchanged, apart from a "Read in <language>" label on the translator. The Figma Community galleries suggested as a reference refuse automated access, so no template was viewed or copied.

- **Hero:** centered headline over a soft blue, lilac and peach gradient, with the laptop rising from the bottom of the screen.
- **Scene:** the caption window is its own layer that lifts off the laptop screen, then settles back as the steps scroll.
- **Languages:** a two-pane translator with a swap button and language choices.
- **Features:** tiles of different sizes around examples of the product.
- **Privacy:** a waveform marks the only stage at which audio is sent. On phones, a highlighted rule does this instead.
- **Navigation:** section links align the section with the top of the screen; its heading clears the floating bar.

Local checks: 244 frontend tests, TypeScript and the production build passed. The browser check passed with WebGL (Intel UHD Graphics 630) and without it, from 360 to 1920 px. Real phones and a GTX 1050 Ti are **NOT VERIFIED**.

## Phase 39D.7 — documentation in the landing design (2026-12-30)

`/docs` and every guide now use the landing page's type, colours, gradient and tiles. The guide text in `documentation.ts` is unchanged.

- **Shared parts:** `immersive/SiteChrome.tsx` holds the header and footer for both pages. Page styles are in `documentation.css`; the old docs rules were removed from `styles.css`.
- **Home:** search and common tasks in the hero, then the twelve guides in four tiles, grouped by category.
- **Guides:** guide list, article and contents side by side on wide screens. Below 961 px the guide list is hidden and the contents fold into "On this page".
- **Light only:** like the landing page, the documentation no longer has a theme switch. The workspace keeps its themes.
- **Menu:** Escape closes the mobile menu on both pages. Troubleshooting and Changelog moved from the docs menu to the footer.

`npm run test:docs-browser` checks the pages in a real browser and needs the dev server on port 5173.
## Phase 39D.8 — sign in and register in the landing design (2026-12-30)

`/login` and `/register` now use the landing page's header, type, gradient and buttons. Form fields, validation, safe return paths, invitation codes and API calls are unchanged.

- **Themes:** a Light/Dark switch in the header. It sets the existing `talkbuddy-theme` preference, so the workspace opens in the same theme. New visitors still start in dark.
- **Beside the form:** a greeting shown as captions, in German on sign in and Spanish on register. It is fixed example text, and is hidden below 961 px.
- **Error message:** a failed sign-in no longer stays on screen when switching to register.
- **Loading:** the page is now loaded on demand, like the other public pages.
- **Reference:** the Dribbble search suggested for the dark theme returned an empty page to automated access, so no design from it was viewed or copied.

`npm run test:auth-browser` checks both pages in both themes with made-up API answers. It needs the dev server on port 5173.

## 39D.9 Signed-in pages

The workspace now shares the public pages' font, colours, rounded shapes and light/dark tokens (`src/styles.css`). The menu and header float over the sign-in gradient, and small all-caps labels are gone. No API or behaviour changed.

- `node scripts/workspace-preview.mjs` serves the app with made-up data on port 5174.
- `node scripts/workspace-browser-check.mjs light` (or `dark`) checks 13 pages at five widths. Set `BROWSER_SITE` to check another local server.
- Buttons are the black pill used on the public pages (light in dark mode) with an outlined second button, chosen over violet, gradient and rounded versions.
