"""Opt-in Windows playback-endpoint loopback; never selects a microphone or VB-CABLE by default."""

from dataclasses import dataclass
from queue import Empty, Full, Queue
from threading import Event
import time
from typing import Any, Callable

import numpy as np

from desktop_bridge.microphone import CaptureConfig, CaptureError, CapturedPhrase, CaptureSummary, PhraseSegmenter


@dataclass(frozen=True)
class LoopbackEndpoint:
    index: int
    name: str
    sample_rate: int
    channels: int
    is_default: bool = False


def _backend() -> Any:
    try:
        import pyaudiowpatch
    except ImportError as exc:
        raise CaptureError("System audio requires PyAudioWPatch. Install desktop_companion/requirements.txt.") from exc
    return pyaudiowpatch


def list_loopback_endpoints(backend: Any = None) -> tuple[LoopbackEndpoint, ...]:
    module = backend or _backend()
    manager = module.PyAudio()
    try:
        try:
            default = int(manager.get_default_wasapi_loopback()["index"])
        except (OSError, LookupError, KeyError):
            default = -1
        return tuple(
            LoopbackEndpoint(int(info["index"]), str(info["name"]),
                             int(info["defaultSampleRate"]), int(info["maxInputChannels"]),
                             int(info["index"]) == default)
            for info in manager.get_loopback_device_info_generator()
            if info.get("isLoopbackDevice") and int(info.get("maxInputChannels", 0)) > 0
            and 8000 <= int(info.get("defaultSampleRate", 0)) <= 192000
        )
    finally:
        manager.terminate()


def select_loopback(index: int | None, endpoints: tuple[LoopbackEndpoint, ...]) -> LoopbackEndpoint:
    if index is None:
        choices = [item for item in endpoints if item.is_default]
    else:
        choices = [item for item in endpoints if item.index == index]
    if not choices:
        raise CaptureError("Selected WASAPI loopback endpoint is unavailable. Refresh devices and select a playback endpoint.")
    return choices[0]


class LoopbackSource:
    kind = "system"

    def __init__(self, endpoint: LoopbackEndpoint, *, backend: Any = None,
                 config: CaptureConfig | None = None) -> None:
        if endpoint.channels < 1 or not 8000 <= endpoint.sample_rate <= 192000:
            raise CaptureError("Selected playback endpoint has no compatible WASAPI loopback input.")
        self.endpoint = endpoint
        self.backend = backend
        self.config = config or CaptureConfig()
        self.config.validate()

    def run(self, on_phrase: Callable[[CapturedPhrase], None], *, stop_event: Event,
            pause_event: Event, on_ready: Callable[[], None] | None = None,
            on_level: Callable[[float], None] | None = None) -> CaptureSummary:
        module = self.backend or _backend()
        manager = module.PyAudio()
        blocks: Queue[tuple[np.ndarray, float]] = Queue(maxsize=self.config.queue_blocks)
        channels = min(2, self.endpoint.channels)
        segmenter = PhraseSegmenter(self.endpoint.sample_rate, self.config)
        dropped_frames = 0
        phrases = 0
        start = time.perf_counter()
        stream = None

        def callback(data: bytes, frame_count: int, _time_info: Any, status: int):
            nonlocal dropped_frames
            if status:
                dropped_frames += frame_count
            if not pause_event.is_set() and not stop_event.is_set():
                try:
                    frame = np.frombuffer(data, dtype="<f4")
                    if frame.size != frame_count * channels:
                        dropped_frames += frame_count
                    else:
                        blocks.put_nowait((frame.reshape(-1, channels).copy(), time.perf_counter() * 1000))
                except Full:
                    dropped_frames += frame_count
                except Exception:
                    dropped_frames += frame_count
            return (None, module.paContinue)

        try:
            if stop_event.is_set():
                return CaptureSummary(0, 0, 0, 0)
            current = manager.get_device_info_by_index(self.endpoint.index)
            if (not current.get("isLoopbackDevice") or current.get("name") != self.endpoint.name
                    or int(current.get("defaultSampleRate", 0)) != self.endpoint.sample_rate):
                raise CaptureError("Selected playback endpoint changed. Refresh devices before starting system capture.")
            stream = manager.open(format=module.paFloat32, channels=channels,
                                  rate=self.endpoint.sample_rate, input=True,
                                  input_device_index=self.endpoint.index, frames_per_buffer=1024,
                                  stream_callback=callback, start=False)
            if stop_event.is_set():
                return CaptureSummary(0, 0, 0, 0)
            stream.start_stream()
            if on_ready is not None and not stop_event.is_set():
                on_ready()
            previous_drops = 0
            was_paused = False
            while not stop_event.is_set():
                if pause_event.is_set():
                    segmenter.reset()
                    was_paused = True
                elif was_paused:
                    segmenter.reset()
                    was_paused = False
                if not stream.is_active():
                    raise CaptureError("System audio endpoint disconnected or loopback stream stopped. Refresh devices.")
                try:
                    block, captured_at = blocks.get(timeout=0.1)
                except Empty:
                    continue
                if pause_event.is_set():
                    segmenter.reset()
                    was_paused = True
                    continue
                if was_paused or dropped_frames != previous_drops:
                    segmenter.reset()
                    was_paused = False
                    previous_drops = dropped_frames
                mono = block.mean(axis=1) if channels > 1 else block[:, 0]
                phrase = segmenter.push(mono, captured_at)
                if on_level is not None:
                    on_level(segmenter.level)
                if phrase is not None:
                    on_phrase(phrase)
                    phrases += 1
        except CaptureError:
            raise
        except Exception as exc:
            raise CaptureError("WASAPI loopback could not start or continue. Check the selected playback endpoint.") from exc
        finally:
            stop_event.set()
            segmenter.reset()
            try:
                if stream is not None:
                    try:
                        if stream.is_active():
                            stream.stop_stream()
                    finally:
                        stream.close()
            finally:
                manager.terminate()
            while not blocks.empty():
                try:
                    blocks.get_nowait()
                except Empty:
                    break
        return CaptureSummary(phrases, dropped_frames, segmenter.dropped_long_phrases,
                              time.perf_counter() - start)
