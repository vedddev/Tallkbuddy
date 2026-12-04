# Frontend control review

These screenshots show the reusable TalkBuddy language selector, microphone device selector, switches, and interpretation controls rendered in a temporary local preview. The device names are sample labels; no microphone permission, authenticated session, audio capture, or provider call was used.

| View | Screenshot |
| --- | --- |
| Desktop, dark, 1440 × 1000 | [controls-desktop-dark.png](controls-desktop-dark.png) |
| Desktop, light, 1440 × 1000 | [controls-desktop-light.png](controls-desktop-light.png) |
| Mobile, dark, 390 × 900 | [controls-mobile-dark.png](controls-mobile-dark.png) |
| Mobile, light, 390 × 900 | [controls-mobile-light.png](controls-mobile-light.png) |

The mobile screenshots used Chrome device emulation because its ordinary headless window enforces a 504 CSS pixel minimum. The emulated viewport measured 390 CSS pixels with `document.documentElement.scrollWidth === 390` in both themes. The preview was removed after capture. Full authenticated page and real audio visual checks remain separate manual checks.
