"""Single-user Qt local socket handoff for protocol launches.

Only a validated backend origin is forwarded. No code, cookie, or capture command
is accepted over this channel.
"""

from PySide6.QtCore import QTimer
from PySide6.QtNetwork import QLocalServer, QLocalSocket

from desktop_companion.launch import parse_connect_uri


SOCKET_NAME = "TalkBuddyDesktopCompanion-v1"


def forward_to_running(uri: str | None) -> bool:
    socket = QLocalSocket()
    socket.connectToServer(SOCKET_NAME)
    if not socket.waitForConnected(1500):
        return False
    payload = (uri or "").encode("utf-8") + b"\n"
    try:
        if socket.write(payload) != len(payload):
            return False
        if socket.bytesToWrite() and not socket.waitForBytesWritten(1500):
            return False
        # Connection alone does not establish that the running GUI received the
        # origin. Its acknowledgement is the handoff's completion boundary.
        if not socket.bytesAvailable() and not socket.waitForReadyRead(1500):
            return False
        return bytes(socket.readAll()) == b"ok"
    finally:
        socket.disconnectFromServer()


class LaunchReceiver:
    def __init__(self, on_connect, on_open) -> None:
        self.server = QLocalServer()
        self.server.setSocketOptions(QLocalServer.SocketOption.UserAccessOption)
        self.server.setMaxPendingConnections(4)
        self._clients: list[QLocalSocket] = []
        self._buffers: dict[QLocalSocket, bytes] = {}
        self._on_connect = on_connect
        self._on_open = on_open
        if not self.server.listen(SOCKET_NAME):
            raise RuntimeError("TalkBuddy Desktop could not create its local launch channel.")
        self.server.newConnection.connect(self._accept)

    def _accept(self) -> None:
        while self.server.hasPendingConnections():
            client = self.server.nextPendingConnection()
            if len(self._clients) >= 4:
                client.disconnectFromServer()
                client.deleteLater()
                continue
            self._clients.append(client)
            timeout = QTimer(client)
            timeout.setSingleShot(True)
            timeout.timeout.connect(client.abort)
            timeout.start(3000)
            client.readyRead.connect(lambda client=client: self._read(client))
            client.disconnected.connect(lambda client=client, timeout=timeout: (
                timeout.stop(), self._read(client), self._remove(client)))
            if client.bytesAvailable():
                self._read(client)

    def _read(self, client: QLocalSocket) -> None:
        data = self._buffers.get(client, b"") + bytes(client.readAll())
        if len(data) > 1024:
            client.disconnectFromServer()
            return
        if not data.endswith(b"\n"):
            self._buffers[client] = data
            return
        self._buffers.pop(client, None)
        data = data[:-1]
        if not data:
            self._on_open()
            client.write(b"ok")
            client.flush()
            return
        try:
            origin = parse_connect_uri(data.decode("utf-8"))
        except (UnicodeError, ValueError):
            client.disconnectFromServer()
            return
        self._on_connect(origin)
        client.write(b"ok")
        client.flush()

    def _remove(self, client: QLocalSocket) -> None:
        self._buffers.pop(client, None)
        if client in self._clients:
            self._clients.remove(client)
        client.deleteLater()

    def close(self) -> None:
        for client in tuple(self._clients):
            client.disconnectFromServer()
        self.server.close()
