"""Desktop brand tokens stay readable in both native themes."""

import pytest

pytest.importorskip("PySide6")

from desktop_companion.floating import FloatingCaptions
from desktop_companion.palette import LIGHT_ACCENT, SKY_PRIMARY, accent_for_theme
from desktop_companion.theme import stylesheet


def test_native_styles_use_shared_sky_palette() -> None:
    assert accent_for_theme("dark") == SKY_PRIMARY
    assert accent_for_theme("light") == LIGHT_ACCENT
    assert f"background: {SKY_PRIMARY}; color: #0F0F15" in stylesheet("dark")
    assert f"background: {LIGHT_ACCENT}; color: #F7F7FA" in stylesheet("light")
    assert f"QProgressBar::chunk {{ background: {SKY_PRIMARY}" in FloatingCaptions._style("dark")
    assert f"QProgressBar::chunk {{ background: {LIGHT_ACCENT}" in FloatingCaptions._style("light")
