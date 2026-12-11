"""Semantic desktop palette shared by the main window and floating surfaces."""

from dataclasses import dataclass


SKY_PRIMARY = "#7CE2FE"
SKY_SECONDARY = "#0EA5E9"
SKY_HIGHLIGHT = "#7DD3FC"
SKY_HOVER = "#A4EAFF"
LIGHT_ACCENT = "#0369A1"
LIGHT_HOVER = "#075985"


@dataclass(frozen=True)
class ThemePalette:
    background: str
    card: str
    sidebar: str
    secondary: str
    border: str
    heading: str
    body: str
    muted: str
    primary: str
    primary_foreground: str
    primary_hover: str
    accent: str
    success: str
    warning: str
    error: str


DARK = ThemePalette(
    "#09090B", "#18181B", "#111113", "#27272A", "#27272A",
    "#FAFAFA", "#D4D4D8", "#A1A1AA", SKY_PRIMARY, "#082F49",
    SKY_HOVER, SKY_HIGHLIGHT, "#4ADE80", "#FBBF24", "#F87171",
)
LIGHT = ThemePalette(
    "#FAFAFA", "#FFFFFF", "#F4F4F5", "#F4F4F5", "#E4E4E7",
    "#09090B", "#27272A", "#52525B", LIGHT_ACCENT, "#FFFFFF",
    LIGHT_HOVER, LIGHT_ACCENT, "#15803D", "#A16207", "#B91C1C",
)


def palette_for_theme(theme: str) -> ThemePalette:
    return DARK if theme == "dark" else LIGHT


def accent_for_theme(theme: str) -> str:
    return palette_for_theme(theme).primary


def hover_for_theme(theme: str) -> str:
    return palette_for_theme(theme).primary_hover
