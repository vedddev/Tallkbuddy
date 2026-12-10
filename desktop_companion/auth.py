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

    def sign_in_with_code(self, server: str, code: str) -> str:
        """Exchange a one-time browser code for a separate in-memory desktop session."""
        origin = server_origin(server)
        if not 32 <= len(code) <= 128:
            raise LiveClientError("Desktop authorization code is invalid.")
        with self._lock:
            if self._client is not None or self._signing_in:
                raise LiveClientError("TalkBuddy Desktop is already signed in.")
            self._signing_in = True
            generation = self._generation
        client = httpx.Client(timeout=10, follow_redirects=False, trust_env=False)
        try:
            response = client.post(f"{origin}/api/desktop/exchange", json={"code": code},
                                   headers={"Origin": origin})
            if response.status_code != 200:
                if response.status_code == 401:
                    raise LiveClientError("This code is invalid, expired, or already used. Generate a new code on the website.")
                if response.status_code == 429:
                    raise LiveClientError("Too many pairing attempts. Wait a moment, then generate a new code.")
                raise LiveClientError("Desktop connection failed. Check the website and try again.")
            data = response.json()
            token, csrf = data.get("session_token"), data.get("csrf_token")
            if not isinstance(token, str) or not isinstance(csrf, str) or len(token) < 32 or len(csrf) != 64:
                raise LiveClientError("Desktop authorization returned an invalid session.")
            client.cookies.set("talkbuddy_session", token)
            client.cookies.set("talkbuddy_csrf", csrf)
            with self._lock:
                if generation != self._generation:
                    raise LiveClientError("Desktop connection was cancelled.")
                self._client, self._server = client, origin
            return str(data.get("account_name") or "TalkBuddy account")
        except httpx.HTTPError as exc:
            raise LiveClientError("Could not reach the TalkBuddy backend.") from exc
        except ValueError as exc:
            raise LiveClientError("Desktop authorization returned an invalid response.") from exc
        finally:
            with self._lock:
                self._signing_in = False
                retained = self._client is client
            if not retained:
                client.cookies.clear()
                client.close()

    def session_cookie(self, server: str) -> str:
        origin = server_origin(server)
        with self._lock:
            if origin != self._server or self._client is None:
                raise LiveClientError("Sign in to this backend before starting translation.")
            cookie = self._client.cookies.get("talkbuddy_session")
            if not cookie:
                raise LiveClientError("Your session has expired. Sign in again.")
            return cookie

    def control_credentials(self, server: str) -> tuple[str, str]:
        """Copy the existing session and CSRF cookie into an in-memory desktop worker."""
        cookie = self.session_cookie(server)
        with self._lock:
            csrf = self._client.cookies.get("talkbuddy_csrf") if self._client else None
        if not csrf:
            raise LiveClientError("Desktop control needs a valid CSRF cookie. Sign in again.")
        return cookie, csrf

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
