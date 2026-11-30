"""Capture-source boundary shared by microphone and WASAPI loopback."""

from threading import Event
from typing import Callable, Protocol

from desktop_bridge.audio_devices import AudioDevice, DeviceError, list_devices
from desktop_bridge.microphone import CapturedPhrase, CaptureSummary, capture_microphone


class CaptureSource(Protocol):
    kind: str

    def run(self, on_phrase: Callable[[CapturedPhrase], None], *, stop_event: Event,
            pause_event: Event, on_ready: Callable[[], None] | None = None,
            on_level: Callable[[float], None] | None = None) -> CaptureSummary: ...


class MicrophoneSource:
    kind = "microphone"

    def __init__(self, device: AudioDevice,
                 capture_fn: Callable[..., CaptureSummary] = capture_microphone,
                 enumerator: Callable[[], list[AudioDevice]] = list_devices) -> None:
        if device.input_channels < 1 or device.cable_output:
            raise DeviceError("Choose a physical microphone with input channels; virtual cable capture is unavailable.")
        self.device = device
        self._capture = capture_fn
        self._enumerator = enumerator

    def run(self, on_phrase: Callable[[CapturedPhrase], None], *, stop_event: Event,
            pause_event: Event, on_ready: Callable[[], None] | None = None,
            on_level: Callable[[float], None] | None = None) -> CaptureSummary:
        if stop_event.is_set():
            return CaptureSummary(0, 0, 0, 0)
        current = next((item for item in self._enumerator() if item.index == self.device.index), None)
        if current is None or current.name != self.device.name or current.host_api != self.device.host_api:
            raise DeviceError("Selected microphone changed or disconnected. Refresh devices and choose it again.")
        return self._capture(self.device, on_phrase, stop_event=stop_event, pause_event=pause_event,
                             on_ready=on_ready, on_level=on_level, report=lambda _: None)

