"""The hosted stack smoke script must not touch a normal database by accident."""

import runpy
from pathlib import Path

import pytest


def test_container_smoke_requires_explicit_disposable_stack(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TALKBUDDY_CI_EPHEMERAL", raising=False)
    script = Path(__file__).resolve().parents[2] / "scripts" / "phase36_stack_smoke.py"
    namespace = runpy.run_path(str(script))
    with pytest.raises(RuntimeError, match="disposable CI stack"):
        namespace["main"]()
