"""Read-only device discovery and explicit selection for the companion."""

from dataclasses import dataclass
from typing import Callable, Sequence

from desktop_bridge.audio_devices import AudioDevice, DeviceError, list_devices, sounddevice_backend


@dataclass(frozen=True)
class DeviceSnapshot:
    inputs: tuple[AudioDevice, ...]
    outputs: tuple[AudioDevice, ...]
    default_input_index: int | None = None
    default_output_index: int | None = None

    def microphone(self, index: int) -> AudioDevice:
        matches = [device for device in self.inputs if device.index == index]
        if not matches:
            raise DeviceError("Selected microphone is unavailable. Refresh devices and choose another input.")
        if matches[0].cable_output:
            raise DeviceError("CABLE Output is a virtual recording source. Choose a physical microphone to avoid feedback.")
        return matches[0]

    def output(self, index: int) -> AudioDevice:
        matches = [device for device in self.outputs if device.index == index]
        if not matches:
            raise DeviceError("Selected playback device is unavailable. Refresh devices and choose another output.")
        return matches[0]


def discover_devices(enumerator: Callable[[], Sequence[AudioDevice]] = list_devices,
                     default_query: Callable[[], Sequence[int]] | None = None) -> DeviceSnapshot:
    devices = tuple(enumerator())
    try:
        defaults = (default_query or (lambda: sounddevice_backend().default.device))()
        default_input = int(defaults[0]) if len(defaults) > 0 and int(defaults[0]) >= 0 else None
        default_output = int(defaults[1]) if len(defaults) > 1 and int(defaults[1]) >= 0 else None
    except Exception:
        # A missing Windows default does not invalidate the explicit device list.
        default_input = default_output = None
    return DeviceSnapshot(
        inputs=tuple(device for device in devices if device.input_channels > 0),
        outputs=tuple(device for device in devices if device.output_channels > 0),
        default_input_index=default_input, default_output_index=default_output,
    )


def device_label(device: AudioDevice, *, default: bool = False) -> str:
    kind = "Virtual cable" if device.cable_input or device.cable_output else "Microphone" if device.input_channels and not device.output_channels else "Playback"
    return f"{device.name} · {kind}{' · Default' if default else ''} · {device.host_api} · {device.default_samplerate} Hz · #{device.index}"

