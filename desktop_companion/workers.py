"""Short, bounded operations run outside the Qt UI thread."""

from collections.abc import Callable
from typing import Any

from PySide6.QtCore import QThread, Signal

from desktop_bridge.audio_devices import DeviceError
from desktop_bridge.live_client import LiveClientError


class TaskThread(QThread):
    succeeded = Signal(object)
    failed = Signal(str)

    def __init__(self, task: Callable[[], Any]) -> None:
        super().__init__()
        self.task = task

    def run(self) -> None:
        try:
            self.succeeded.emit(self.task())
        except (DeviceError, LiveClientError, ValueError) as exc:
            self.failed.emit(str(exc))
        except Exception:
            self.failed.emit("Operation failed. Check backend availability and device settings.")

