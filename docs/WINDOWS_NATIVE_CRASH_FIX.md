# Windows native access violation: Qt startup cancellation

## Incident and evidence

The [Windows portable build run 48469834215](https://github.com/vedddev/Tallkbuddy/actions/runs/48469834215) on commit `52fc458` logged `Windows fatal exception: access violation` in `test_stop_during_socket_startup_never_opens_capture`, line 328 of that revision. Line 328 was `assert worker.wait(3000)`: the main pytest thread was waiting for a `QThread` whose mock WebSocket startup was being cancelled. The traceback did not identify a C++ frame or prove that `QThread.wait()` itself corrupted memory.

That revision's tests created `QApplication` through local Python variables, with no session-long owner. The test file repeatedly exchanged queued Qt signals with live `QThread` objects. Losing the Python-owned application while Qt threads or signal deliveries remain is an object-lifetime hazard. Commit `e8a6261` added a session-scoped strong `QApplication` reference for this module; the next hosted [Windows run 48470726786](https://github.com/vedddev/Tallkbuddy/actions/runs/48470726786) passed 136 desktop tests and package smoke checks. This is the strongest supported explanation for the observed crash. The access violation has not reproduced in the isolated test, so a unique C++ root cause cannot be proven from the available stack alone.

The local and hosted failing environments both used Windows x64, Python 3.11.9, PySide6 Essentials 6.12.0, Shiboken 6.12.0, and websockets 15.0.1. The hosted workflow used pytest 9.2.0, matching the local virtual environment. No dependency downgrade was made.

## Additional cancellation fix

`LiveWorker` now checks Stop again immediately after the connection factory returns and before entering the authenticated WebSocket. It also avoids the optional speech fallback retry if Stop arrived during the first connection attempt. This closes a startup race where a cancelled session could still attempt another connection. Audio capture already had a post-connect Stop gate and remains disabled after cancellation. Existing socket close, capture-thread join, queued-signal cleanup, and explicit capture consent are preserved.

The tests now cover duplicate Stop during blocked socket startup, Stop while the connection factory is blocked, immediate repeated start/stop, a late translation response after Stop, and window logout or quit during blocked startup. The window tests wait for the actual Qt `finished` signal and never dereference a `LiveWorker` after `deleteLater()` has destroyed its native object. Existing window tests cover normal pause/resume, tray Stop, and logout cleanup.

## Verification

Local Windows target test: 1 passed with `python -X faulthandler -m pytest -vv -s desktop_companion/tests/test_live_pipeline.py::test_stop_during_socket_startup_never_opens_capture`. The same target passed **20 separate Python processes**. The complete test file passed **16 tests** after the added cases; window startup logout/quit tests passed **2 cases**. Full desktop and bridge suite: **141 passed**. Backend: **307 passed, 2 skipped**. Frontend: **220 passed** with two workers. TypeScript typecheck, frontend production build, and `git diff --check` passed. The requested three consecutive hosted Windows results are recorded below once available.

These tests use mock sockets and audio sources and do not verify physical microphone, WASAPI, or paid provider behavior.

## Hosted Windows follow-up

The focused fix was committed as `b994068` and pushed to `feature/phase20-glossary`. [Push CI 48473366227](https://github.com/vedddev/Tallkbuddy/actions/runs/48473366227) and [PR CI 48473371445](https://github.com/vedddev/Tallkbuddy/actions/runs/48473371445) passed. The manual Windows portable workflow completed three consecutive runs, numbered 6, 7, and 8, on the same commit:

| Run | Desktop and bridge tests | Dependency audit | Package build and extracted smoke |
| --- | --- | --- | --- |
| [48473427252](https://github.com/vedddev/Tallkbuddy/actions/runs/48473427252) | 141 passed | No known vulnerabilities | Passed |
| [48473755707](https://github.com/vedddev/Tallkbuddy/actions/runs/48473755707) | 141 passed | No known vulnerabilities | Passed |
| [48473758945](https://github.com/vedddev/Tallkbuddy/actions/runs/48473758945) | 141 passed | No known vulnerabilities | Passed |

No access violation occurred in these runs. This meets the requested hosted repeatability gate for the test scenario; it does not establish a definitive Shiboken C++ cause or prove that every native Qt race is impossible. No package was downloaded locally, no real-device capture or paid provider request occurred, and no merge or deployment followed.
