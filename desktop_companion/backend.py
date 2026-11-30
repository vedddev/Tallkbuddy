"""Authenticated live-session connection factory; reuses the existing bridge protocol."""

from desktop_bridge.live_client import TranslationConnection

from desktop_companion.auth import DesktopAuth
from desktop_companion.settings import CompanionSettings


class BackendConnectionFactory:
    def __init__(self, auth: DesktopAuth) -> None:
        self.auth = auth

    def translation(self, settings: CompanionSettings, *, synthesize_speech: bool = True) -> TranslationConnection:
        value = settings.validated()
        cookie = self.auth.session_cookie(value.server)
        # The bridge owns JSON start, binary WAV, result ordering, Origin, and cookie handling.
        # History stays off until consent-aware owned session creation is implemented.
        return TranslationConnection(value.server, cookie, value.source, value.target,
                                     save_history=False, synthesize_speech=synthesize_speech)

