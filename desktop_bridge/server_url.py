"""Lightweight backend-origin validation for desktop protocol launches."""

from urllib.parse import urlsplit


class LiveClientError(RuntimeError):
    pass


def server_origin(server: str) -> str:
    parsed = urlsplit(server)
    if parsed.username or parsed.password or parsed.path not in ("", "/") or parsed.query or parsed.fragment:
        raise LiveClientError("Use a server origin without credentials, path, query, or fragment.")
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise LiveClientError("Server must include an HTTP(S) scheme and hostname.")
    if parsed.scheme == "http" and parsed.hostname not in ("localhost", "127.0.0.1", "::1"):
        raise LiveClientError("Remote servers require HTTPS/WSS.")
    return f"{parsed.scheme}://{parsed.netloc}"
