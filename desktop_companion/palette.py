"""Shared desktop brand colors; semantic text accents differ by theme for contrast."""

SKY_PRIMARY = "#38BDF8"
SKY_SECONDARY = "#0EA5E9"
SKY_HIGHLIGHT = "#7DD3FC"
SKY_HOVER = "#0284C7"
LIGHT_ACCENT = "#0369A1"
LIGHT_HOVER = "#075985"


def accent_for_theme(theme: str) -> str:
    return SKY_PRIMARY if theme == "dark" else LIGHT_ACCENT


def hover_for_theme(theme: str) -> str:
    return SKY_HOVER if theme == "dark" else LIGHT_HOVER
