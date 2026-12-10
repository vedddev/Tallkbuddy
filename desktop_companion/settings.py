"""Non-sensitive desktop preferences; credentials are never persisted here."""

from dataclasses import dataclass, replace
import sys
from typing import Any, Protocol

from desktop_bridge.live_client import LiveClientError, language_code, server_origin
from desktop_companion.activity_detection import SUPPORTED_APPS
from desktop_companion.shortcut_config import ACTION_NAMES, DEFAULT_SHORTCUTS, validate_shortcuts


class SettingsStore(Protocol):
    def value(self, key: str, default: Any = None) -> Any: ...
    def setValue(self, key: str, value: Any) -> None: ...


@dataclass(frozen=True)
class CompanionSettings:
    server: str = "http://127.0.0.1:8000"
    source: str = "auto"
    target: str = "hi"
    audio_source: str = "microphone"
    microphone_index: int | None = None
    output_index: int | None = None
    theme: str = "dark"
    save_history: bool = False
    minimize_to_tray: bool = True
    floating_enabled: bool = True
    always_on_top: bool = True
    caption_mode: str = "bilingual"
    caption_font_size: int = 12
    caption_opacity: float = 0.94
    caption_width: int = 420
    caption_position: str = "bottom"
    widget_x: int | None = None
    widget_y: int | None = None
    shortcuts_enabled: bool = True
    shortcuts: tuple[str, ...] = DEFAULT_SHORTCUTS
    detection_enabled: bool = False
    meeting_suggestions: bool = True
    media_suggestions: bool = True
    detection_apps: tuple[str, ...] = SUPPORTED_APPS
    detection_cooldown_seconds: int = 300

    def validated(self, *, allow_unconfigured: bool = False) -> "CompanionSettings":
        server = "" if allow_unconfigured and not self.server else server_origin(self.server)
        source = language_code(self.source, allow_auto=True)
        target = language_code(self.target)
        if self.audio_source not in {"microphone", "system"}:
            raise ValueError("Audio source must be microphone or system.")
        if (not isinstance(self.detection_cooldown_seconds, int)
                or not 30 <= self.detection_cooldown_seconds <= 3600):
            raise ValueError("Detection cooldown must be 30 to 3600 seconds.")
        if len(self.detection_apps) != len(set(self.detection_apps)) or not set(self.detection_apps) <= set(SUPPORTED_APPS):
            raise ValueError("Detection applications are invalid.")
        if self.theme not in {"dark", "light"}:
            raise ValueError("Theme must be dark or light.")
        if self.caption_mode not in {"translated", "bilingual"}:
            raise ValueError("Caption mode must be translated or bilingual.")
        if not 10 <= self.caption_font_size <= 24 or not 0.55 <= self.caption_opacity <= 1:
            raise ValueError("Caption font size or opacity is outside the supported range.")
        if not 300 <= self.caption_width <= 800 or self.caption_position not in {"top", "bottom"}:
            raise ValueError("Caption width or position is invalid.")
        if (self.widget_x is None) != (self.widget_y is None):
            raise ValueError("Widget position requires both coordinates.")
        if self.widget_x is not None and (not -100000 <= self.widget_x <= 100000 or not -100000 <= self.widget_y <= 100000):
            raise ValueError("Widget position is outside the supported desktop range.")
        validate_shortcuts(self.shortcuts)
        for index in (self.microphone_index, self.output_index):
            if index is not None and (not isinstance(index, int) or index < 0):
                raise ValueError("Audio device indices must be nonnegative integers.")
        if self.save_history:
            raise ValueError("Desktop history saving is not available until a consent-aware session is implemented.")
        return replace(self, server=server, source=source, target=target)

    @classmethod
    def from_store(cls, store: SettingsStore) -> "CompanionSettings":
        # A portable build must ask for its backend origin; local source runs keep
        # the development loopback convenience without bundling it as a default.
        default_server = "" if getattr(sys, "frozen", False) else cls.server
        try:
            return cls(
                server=str(store.value("server", default_server)),
                source=str(store.value("source", cls.source)),
                target=str(store.value("target", cls.target)),
                audio_source=str(store.value("audio_source", cls.audio_source)),
                theme=str(store.value("theme", cls.theme)),
                minimize_to_tray=str(store.value("minimize_to_tray", "true")).lower() == "true",
                floating_enabled=str(store.value("floating_enabled", "true")).lower() == "true",
                always_on_top=str(store.value("always_on_top", "true")).lower() == "true",
                caption_mode=str(store.value("caption_mode", "bilingual")),
                caption_font_size=int(store.value("caption_font_size", 12)),
                caption_opacity=float(store.value("caption_opacity", 0.94)),
                caption_width=int(store.value("caption_width", 420)),
                caption_position=str(store.value("caption_position", "bottom")),
                widget_x=int(store.value("widget_x")) if store.value("widget_x") is not None else None,
                widget_y=int(store.value("widget_y")) if store.value("widget_y") is not None else None,
                shortcuts_enabled=str(store.value("shortcuts_enabled", "true")).lower() == "true",
                shortcuts=tuple(str(store.value(f"shortcut_{name}", DEFAULT_SHORTCUTS[index]))
                                for index, name in enumerate(ACTION_NAMES)),
                detection_enabled=str(store.value("detection_enabled", "false")).lower() == "true",
                meeting_suggestions=str(store.value("meeting_suggestions", "true")).lower() == "true",
                media_suggestions=str(store.value("media_suggestions", "true")).lower() == "true",
                detection_apps=tuple(app for app in SUPPORTED_APPS
                                     if str(store.value(f"detect_{app}", "true")).lower() == "true"),
                detection_cooldown_seconds=int(store.value("detection_cooldown_seconds", 300)),
            ).validated(allow_unconfigured=True)
        except (ValueError, TypeError, LiveClientError):
            return replace(cls(), server=default_server)

    def save(self, store: SettingsStore) -> None:
        value = self.validated()
        # Device indices are session-only because Windows may reassign them after a reboot.
        for key in ("server", "source", "target", "audio_source", "theme", "minimize_to_tray",
                    "floating_enabled", "always_on_top", "caption_mode", "caption_font_size",
                    "caption_opacity", "caption_width", "caption_position", "shortcuts_enabled",
                    "detection_enabled", "meeting_suggestions", "media_suggestions", "detection_cooldown_seconds"):
            store.setValue(key, getattr(value, key))
        for app in SUPPORTED_APPS:
            store.setValue(f"detect_{app}", app in value.detection_apps)
        for key in ("widget_x", "widget_y"):
            if getattr(value, key) is None:
                # QSettings.remove is available on the real store; simple test stores may omit it.
                remove = getattr(store, "remove", None)
                if callable(remove):
                    remove(key)
            else:
                store.setValue(key, getattr(value, key))
        for index, name in enumerate(ACTION_NAMES):
            store.setValue(f"shortcut_{name}", value.shortcuts[index])
