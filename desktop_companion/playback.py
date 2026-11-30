"""Cancellable local translated-WAV playback; never routes raw capture audio."""

from threading import Event
from typing import Any, Callable

from desktop_bridge.audio_devices import AudioDevice, list_devices, sounddevice_backend
from desktop_bridge.wav_player import PlaybackError, adapt_channels, load_pcm_wav_bytes, resample_audio


def is_virtual_cable_output(device: AudioDevice) -> bool:
    name = device.name.casefold()
    return device.cable_input or "vb-audio" in name or "cable in" in name


def play_translated_wav(data: bytes, device: AudioDevice, stop_event: Event,
                        *, on_started: Callable[[], None] | None = None,
                        backend: Any = None,
                        enumerator: Callable[..., list[AudioDevice]] = list_devices) -> bool:
    audio = load_pcm_wav_bytes(data)
    if device.output_channels < 1 or is_virtual_cable_output(device):
        raise PlaybackError("Choose a local headphone or speaker output for translated speech; virtual cable output is disabled.")
    backend = backend or sounddevice_backend()
    current = next((item for item in enumerator(backend) if item.index == device.index), None)
    if current is None or current.name != device.name or current.host_api != device.host_api:
        raise PlaybackError("Selected playback output changed or disconnected. Refresh devices before continuing.")
    channels = min(2, device.output_channels)
    rate = device.default_samplerate
    try:
        backend.check_output_settings(device=device.index, samplerate=rate, channels=channels, dtype="float32")
        samples = adapt_channels(resample_audio(audio.samples, audio.sample_rate, rate), channels)
        with backend.OutputStream(device=device.index, samplerate=rate, channels=channels, dtype="float32") as stream:
            for start in range(0, len(samples), 1024):
                if stop_event.is_set():
                    return False
                stream.write(samples[start:start + 1024])
                if start == 0 and on_started is not None:
                    on_started()
    except Exception as exc:
        raise PlaybackError("Translated speech playback failed. Check the selected output device.") from exc
    return not stop_event.is_set()
