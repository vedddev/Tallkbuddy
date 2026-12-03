"""In-memory desktop account session using the existing backend login flow."""

from threading import RLock
from typing import Callable

import httpx

from desktop_bridge.live_client import LiveClientError, login, logout, server_origin


class DesktopAuth:
    def __init__(self, *, login_fn: Callable[..., httpx.Client] = login,
                 logout_fn: Callable[[str, httpx.Client], None] = logout) -> None:
        self._lock = RLock()
        self._client: httpx.Client | None = None
        self._server: str | None = None
        self._signing_in = False
        self._generation = 0
        self._login = login_fn
        self._logout = logout_fn

    @property
    def signed_in(self) -> bool:
        with self._lock:
            return bool(self._client and self._client.cookies.get("talkbuddy_session"))

    def sign_in(self, server: str, email: str, password: str) -> None:
        origin = server_origin(server)
        if not email.strip() or not password:
            raise LiveClientError("Enter your email and password.")
        with self._lock:
            if self._client is not None or self._signing_in:
                raise LiveClientError("Sign out before switching accounts or servers.")
            self._signing_in = True
            generation = self._generation
        try:
            client = self._login(origin, email.strip(), password)
            if not client.cookies.get("talkbuddy_session"):
                client.close()
                raise LiveClientError("Login did not create a session.")
            with self._lock:
                if generation == self._generation:
                    self._client = client
                    self._server = origin
                    return
            try:
                self._logout(origin, client)
            finally:
                client.cookies.clear()
                client.close()
            raise LiveClientError("Sign-in was cancelled.")
        finally:
            with self._lock:
                self._signing_in = False

    def session_cookie(self, server: str) -> str:
        origin = server_origin(server)
        with self._lock:
            if origin != self._server or self._client is None:
                raise LiveClientError("Sign in to this backend before starting translation.")
            cookie = self._client.cookies.get("talkbuddy_session")
            if not cookie:
                raise LiveClientError("Your session has expired. Sign in again.")
            return cookie

    def sign_out(self) -> None:
        with self._lock:
            self._generation += 1
            client, server = self._client, self._server
            self._client = None
            self._server = None
        if client is None:
            return
        try:
            if server:
                self._logout(server, client)
        finally:
            client.cookies.clear()
            client.close()

