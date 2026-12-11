# Experimental sky-blue theme

Branch: `feature/sky-blue-theme`, based on `feature/phase38-staging`. This branch changes branding and presentation only. It does not change authentication, audio capture, translation, database, or API behavior.

## Palette

The premium revision uses `#09090B` for the dark canvas, `#18181B` for cards, and `#111113` for the sidebar. Its primary is `#7CE2FE`, with `#082F49` foreground and `#A4EAFF` hover. Secondary surfaces and borders use `#27272A`; body and muted text use `#D4D4D8` and `#A1A1AA`. `frontend/src/styles.css` defines the complete semantic palette, including success, warning, and error. The light palette uses a white card, zinc canvas, and deeper `#0369A1` primary so small accent text and controls remain readable. The native companion mirrors semantic colors in `desktop_companion/palette.py`.

Geist and Geist Mono are requested via Google Fonts. If fonts are unavailable, the UI falls back to system and Noto fonts; Hindi, Marathi, and Japanese receive explicit fallback stacks. The desktop uses installed Geist when present and Windows/system fallbacks otherwise. Font loading depends on network availability and the deployment's font policy.

The landing page, authentication screens, dashboard, interpretation, meeting intelligence, settings, history, and documentation inherit shared tokens. The documentation illustration, text translator accents, favicon, desktop tray/icon, activity notice, floating widget, and measured audio waveform were updated where they previously used literal violet colors. Error, warning, and success colors retain their semantic meaning.

## Visual comparison

Qt offscreen captures from the same desktop widget state, without signing in or capturing audio:

| Theme | Before | After |
| --- | --- | --- |
| Dark | [Violet widget](screenshots/sky-blue-theme/widget-before-dark.png) | [Sky-blue widget](screenshots/sky-blue-theme/widget-after-dark.png) |
| Light | [Violet widget](screenshots/sky-blue-theme/widget-before-light.png) | [Sky-blue widget](screenshots/sky-blue-theme/widget-after-light.png) |

The premium revision also has same-state captures: [dark before](screenshots/sky-blue-theme/widget-premium-before-dark.png), [dark after](screenshots/sky-blue-theme/widget-premium-after-dark.png), [light before](screenshots/sky-blue-theme/widget-premium-before-light.png), and [light after](screenshots/sky-blue-theme/widget-premium-after-light.png).

These are automated native widget renders, not interactive Windows desktop screenshots. The offscreen platform lacks some Windows font glyphs, so controls appear as squares. Chrome and Edge headless both failed before rendering with GPU process exit `-1073741790`; a software-rendering retry also did not produce a screenshot. Website before-and-after visual screenshots and interactive dark/light review remain **NOT VERIFIED** on this machine.

## Verification

Premium revision local checks: frontend **231 passed**, TypeScript typecheck passed, Vite production build passed, desktop and bridge **147 passed**, and desktop Python compilation passed. The focused theme test checks brand tokens and text/button contrast in both web themes; native tests check shared palette use in window and floating-widget styles. `git diff --check` is run before commit. Manual browser and real Windows visual review are still required before considering this experimental palette for staging.
