"""Authenticated, bounded website command polling; never captures audio itself."""

from queue import Empty, Full, Queue
from threading import Event, Lock
from time import monotonic

import httpx
from PySide6.QtCore import QThread, Signal

from desktop_bridge.live_client import server_origin


class LeaseLost(RuntimeError):
    """The process-local relay lease disappeared after a backend restart."""


class DesktopWebControl(QThread):
    command = Signal(object)
    unavailable = Signal(str)
    authentication_lost = Signal()

    def __init__(self, server: str, session_cookie: str, csrf_cookie: str) -> None:
        super().__init__()
        self.server = server_origin(server)
        self._session_cookie = session_cookie
        self._csrf_cookie = csrf_cookie
        self._stop = Event()
        self._lock = Lock()
        self._snapshot = {"state": "idle", "source": "microphone", "target": "hi",
                          "source_language": "auto", "capture_active": False}
        self._status_dirty = True
        self._acknowledged: Queue[str] = Queue(maxsize=1)

    def update_status(self, state: str, source: str, target: str, capture_active: bool,
                      source_language: str = "auto") -> None:
        with self._lock:
            next_snapshot = {"state": state, "source": source, "target": target,
                             "source_language": source_language, "capture_active": capture_active}
            if next_snapshot != self._snapshot:
                self._snapshot = next_snapshot
                self._status_dirty = True

    def acknowledge(self, command_id: str) -> None:
        try:
            self._acknowledged.put_nowait(command_id)
        except Full:
            pass  # At most one command is outstanding; stop clears the lease.

    def request_stop(self) -> None:
        self._stop.set()

    @staticmethod
    def _post(client: httpx.Client, path: str, payload: dict) -> dict:
        response = client.post(path, json=payload)
        if response.status_code in {401, 403}:
            raise PermissionError("Desktop account session expired. Sign in again.")
        if response.status_code == 404 and path in {"/api/desktop/heartbeat", "/api/desktop/next", "/api/desktop/ack"}:
            raise LeaseLost("Desktop control lease expired.")
        if response.status_code >= 400:
            raise RuntimeError("Desktop control is unavailable. Check the backend connection.")
        try:
            value = response.json()
        except ValueError as exc:
            raise RuntimeError("Desktop control returned an invalid response.") from exc
        if not isinstance(value, dict):
            raise RuntimeError("Desktop control returned an invalid response.")
        return value

    def run(self) -> None:
        proof: dict[str, str] | None = None
        pending: str | None = None
        failures = 0
        last_heartbeat = 0.0
        try:
            with httpx.Client(base_url=self.server, timeout=2, follow_redirects=False, trust_env=False,
                              headers={"Origin": self.server, "X-CSRF-Token": self._csrf_cookie},
                              cookies={"talkbuddy_session": self._session_cookie,
                                       "talkbuddy_csrf": self._csrf_cookie}) as client:
                def register() -> dict[str, str]:
                    for attempt in range(3):
                        if self._stop.is_set():
                            raise RuntimeError("Desktop connection was cancelled.")
                        try:
                            value = self._post(client, "/api/desktop/register", {})
                            if not isinstance(value.get("lease_id"), str) or not isinstance(value.get("lease_secret"), str):
                                raise RuntimeError("Desktop registration returned an invalid response.")
                            return value
                        except httpx.HTTPError:
                            if attempt == 2:
                                raise
                            self._stop.wait(2 ** attempt)
                    raise RuntimeError("Desktop registration is unavailable.")

                proof = register()
                last_heartbeat = 0.0
                while not self._stop.is_set():
                    try:
                        if pending is not None:
                            try:
                                command_id = self._acknowledged.get_nowait()
                            except Empty:
                                command_id = None
                            if command_id == pending:
                                self._post(client, "/api/desktop/ack", {**proof, "command_id": pending})
                                pending = None
                        with self._lock:
                            snapshot = self._snapshot.copy()
                            status_dirty = self._status_dirty
                        # /next renews the lease. Heartbeat carries status only
                        # when it changes or every ten seconds as a safety check.
                        if status_dirty or monotonic() - last_heartbeat >= 10:
                            self._post(client, "/api/desktop/heartbeat", {**proof, **snapshot})
                            last_heartbeat = monotonic()
                            with self._lock:
                                if self._snapshot == snapshot:
                                    self._status_dirty = False
                        if pending is None and not self._stop.is_set():
                            value = self._post(client, "/api/desktop/next", proof)
                            candidate = value.get("command")
                            if isinstance(candidate, dict) and isinstance(candidate.get("id"), str):
                                pending = candidate["id"]
                                self.command.emit(candidate)
                        failures = 0
                    except LeaseLost:
                        # A restart discards commands and leases. Never replay a
                        # command or start capture when restoring presence.
                        pending = None
                        while True:
                            try:
                                self._acknowledged.get_nowait()
                            except Empty:
                                break
                        if not self._stop.is_set():
                            proof = register()
                            last_heartbeat = 0.0
                            with self._lock:
                                self._status_dirty = True
                        failures = 0
                    except (httpx.HTTPError, RuntimeError) as exc:
                        failures += 1
                        if failures >= 3:
                            raise RuntimeError("Desktop control lost its backend connection.") from exc
                    self._stop.wait(2)
                try:
                    self._post(client, "/api/desktop/unregister", proof)
                except (httpx.HTTPError, RuntimeError, PermissionError):
                    pass  # The short lease expires automatically.
        except PermissionError as exc:
            self.authentication_lost.emit()
            self.unavailable.emit(str(exc))
        except (httpx.HTTPError, RuntimeError) as exc:
            self.unavailable.emit(str(exc))
        finally:
            self._session_cookie = ""
            self._csrf_cookie = ""
