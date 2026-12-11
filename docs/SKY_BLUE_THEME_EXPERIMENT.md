# Experimental sky-blue theme

Branch: `feature/sky-blue-theme`, based on `feature/phase38-staging`. This branch changes branding and presentation only. It does not change authentication, audio capture, translation, database, or API behavior.

## Palette

The web theme defines the requested brand palette once in `frontend/src/styles.css`: primary `#38BDF8`, secondary `#0EA5E9`, highlight `#7DD3FC`, and hover `#0284C7`. Dark controls use the bright primary with charcoal text. Light controls and small accent text use deeper semantic blues (`#0369A1`, hover `#075985`) to keep text contrast above 4.5:1 against their surfaces. Legacy `mint` and `lime` utility names in the text translator now resolve to sky-blue theme tokens. The native companion keeps the same brand colors in `desktop_companion/palette.py` and uses a darker light-theme accent.

The landing page, authentication screens, dashboard, interpretation, meeting intelligence, settings, history, and documentation inherit shared tokens. The documentation illustration, text translator accents, favicon, desktop tray/icon, activity notice, floating widget, and measured audio waveform were updated where they previously used literal violet colors. Error, warning, and success colors retain their semantic meaning.

## Visual comparison

Qt offscreen captures from the same desktop widget state, without signing in or capturing audio:

| Theme | Before | After |
| --- | --- | --- |
| Dark | [Violet widget](screenshots/sky-blue-theme/widget-before-dark.png) | [Sky-blue widget](screenshots/sky-blue-theme/widget-after-dark.png) |
| Light | [Violet widget](screenshots/sky-blue-theme/widget-before-light.png) | [Sky-blue widget](screenshots/sky-blue-theme/widget-after-light.png) |

These are automated native widget renders, not interactive Windows desktop screenshots. The offscreen platform lacks some Windows font glyphs, so controls appear as squares. Chrome and Edge headless both failed before rendering with GPU process exit `-1073741790`; a software-rendering retry also did not produce a screenshot. Website before-and-after visual screenshots and interactive dark/light review remain **NOT VERIFIED** on this machine.

## Verification

Local frontend: **231 passed**, TypeScript typecheck and Vite production build passed. Local desktop and bridge: **147 passed** in a verbose combined run; a prior quiet combined run was interrupted after it stopped producing output, so the successful run is the recorded result. Python compilation and `git diff --check` passed. The focused theme test checks color contrast in both web themes; the native test checks shared palette use in window and floating-widget styles. Manual browser and real Windows visual review are still required before considering this experimental palette for staging.
