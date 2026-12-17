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
