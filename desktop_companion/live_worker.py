"""Bounded background capture, translation, and optional local playback."""

from queue import Empty, Full, Queue
from threading import Event, Lock, Thread
import time
from typing import Callable

from PySide6.QtCore import QThread, Signal

from desktop_bridge.audio_devices import AudioDevice
from desktop_bridge.live_client import SpeechUnavailable, TranslationConnection
from desktop_bridge.microphone import CapturedPhrase
from desktop_companion.audio_sources import CaptureSource
from desktop_companion.playback import play_translated_wav


def phrase_timing(phrase: CapturedPhrase, response: object, caption_at_ms: float) -> dict[str, float | None] | None:
    """Client durations use one monotonic clock; server stages come from the response."""
    submitted = getattr(response, "submitted_at_ms", None)
    if not isinstance(submitted, (float, int)):
        return None
    return {
        "capture_ms": phrase.capture_duration_ms,
        "finalize_ms": max(0.0, phrase.emitted_at_ms - phrase.speech_end_at_ms),
        "queue_ms": max(0.0, submitted - phrase.emitted_at_ms),
        "socket_roundtrip_ms": getattr(response, "websocket_roundtrip_ms", None),
        "stt_ms": getattr(response, "stt_ms", None),
        "translation_ms": getattr(response, "translation_ms", None),
        "tts_ms": getattr(response, "tts_ms", None),
        "caption_ms": max(0.0, caption_at_ms - phrase.speech_end_at_ms),
        "playback_ms": None,
    }


class LiveWorker(QThread):
    state_changed = Signal(str)
    caption = Signal(str, str, str, str)
    level_changed = Signal(float)
    warning = Signal(str)
    counters = Signal(int, int)
    timing = Signal(object)

    def __init__(self, source: CaptureSource, connection_factory: Callable[[], TranslationConnection],
                 *, playback_output: AudioDevice | None = None,
                 playback: Callable[..., bool] = play_translated_wav) -> None:
        super().__init__()
        self.source = source
        self.connection_factory = connection_factory
        self.playback_output = playback_output if source.kind == "microphone" else None
        self.playback = playback
        self.stop_event = Event()
        self.pause_event = Event()
        self.playback_cancel = Event()
        self._user_paused = False
        self._lock = Lock()
        self._connection: TranslationConnection | None = None
        self._cancel_thread: Thread | None = None
        self._queue: Queue[CapturedPhrase] = Queue(maxsize=3)
        self.captured = 0
        self.completed = 0
        self.dropped = 0
        self._last_level = 0.0
        self._last_level_report = 0.0

    def pause_capture(self) -> None:
        with self._lock:
            self._user_paused = True
            self.pause_event.set()
            self.playback_cancel.set()
        self.state_changed.emit("paused")
        self.level_changed.emit(0)

    def resume_capture(self) -> None:
        with self._lock:
            self._user_paused = False
            if not self.stop_event.is_set():
                self.pause_event.clear()
                self.playback_cancel = Event()
        if not self.stop_event.is_set():
            self.state_changed.emit("listening")

    def request_stop(self) -> None:
        self.stop_event.set()
        self.pause_event.set()
        self.playback_cancel.set()
        self.state_changed.emit("stopping")
        self.level_changed.emit(0)
        with self._lock:
            connection = self._connection
            if connection is not None and self._cancel_thread is None:
                self._cancel_thread = Thread(target=connection.close, name="TalkBuddySocketCancel", daemon=False)
                self._cancel_thread.start()

    def _on_phrase(self, phrase: CapturedPhrase) -> None:
        if self.stop_event.is_set():
            return
        self.captured += 1
        try:
            self._queue.put_nowait(phrase)
        except Full:
            self.dropped += 1
            self.warning.emit("Translation backlog full; a completed phrase was discarded.")
        self.counters.emit(self.captured, self.dropped)

    def _on_level(self, value: float) -> None:
        now = time.monotonic()
        if not self.pause_event.is_set() and now - self._last_level_report >= 0.1:
            self._last_level_report = now
            self.level_changed.emit(min(1.0, max(0.0, value * 8)))

    def run(self) -> None:
        capture_done = Event()
        capture_error: list[Exception] = []
        capture_summaries = []
        capture_thread: Thread | None = None
        connection: TranslationConnection | None = None

        def capture() -> None:
            try:
                capture_summaries.append(self.source.run(
                    self._on_phrase, stop_event=self.stop_event, pause_event=self.pause_event,
                    on_ready=lambda: self.state_changed.emit("listening"), on_level=self._on_level))
            except Exception as exc:
                capture_error.append(exc)
            finally:
                capture_done.set()

        try:
            self.state_changed.emit("connecting")
            if self.stop_event.is_set():
                return
            connection = self.connection_factory()
            if self.stop_event.is_set():
                return
            with self._lock:
                self._connection = connection
            try:
                connection.__enter__()
            except SpeechUnavailable:
                if self.stop_event.is_set():
                    return
                connection.synthesize_speech = False
                self.playback_output = None
                self.warning.emit("Cloud speech is unavailable. Continuing with translated captions only.")
                connection.__enter__()  # no phrase was submitted, so this cannot duplicate translation
            if self.stop_event.is_set():
                return
            capture_thread = Thread(target=capture, name="TalkBuddyCapture", daemon=False)
            capture_thread.start()
            last_exchange = time.monotonic()
            while not self.stop_event.is_set():
                if capture_done.is_set() and self._queue.empty():
                    if capture_error:
                        raise capture_error[0]
                    break
                try:
                    phrase = self._queue.get(timeout=0.1)
                except Empty:
                    if time.monotonic() - last_exchange >= 20:
                        connection.heartbeat()
                        last_exchange = time.monotonic()
                    continue
                if self.stop_event.is_set():
                    break
                self.state_changed.emit("processing")
                if time.monotonic() - last_exchange >= 45:
                    connection.close()
                    if self.stop_event.is_set():
                        break
                    connection.__enter__()  # reconnect only before submission; never replay a phrase
                response = connection.translate(phrase)
                last_exchange = time.monotonic()
                if self.stop_event.is_set():
                    break
                self.caption.emit(response.original, response.translated,
                                  response.detected_language or "Unknown", connection.target)
                measurements = phrase_timing(phrase, response, time.perf_counter() * 1000)
                if measurements is not None:
                    self.timing.emit(measurements)
                self.completed += 1
                if response.speech_error:
                    self.warning.emit("Translated captions are available; speech synthesis is unavailable.")
                if response.wav_bytes is not None and self.playback_output is not None and not self._user_paused:
                    self.pause_event.set()  # microphone suppression during local translated playback
                    try:
                        def playback_started() -> None:
                            self.state_changed.emit("playing")
                            if measurements is not None:
                                self.timing.emit({**measurements,
                                                  "playback_ms": max(0.0, time.perf_counter() * 1000 - phrase.speech_end_at_ms)})
                        self.playback(response.wav_bytes, self.playback_output, self.playback_cancel,
                                      on_started=playback_started)
                    finally:
                        with self._lock:
                            if not self._user_paused and not self.stop_event.is_set():
                                self.pause_event.clear()
                if not self.stop_event.is_set():
                    self.state_changed.emit("paused" if self._user_paused else "listening")
        except Exception as exc:
            if not self.stop_event.is_set():
                self.state_changed.emit("disconnected" if "disconnect" in str(exc).lower() else "error")
                self.warning.emit(str(exc) if type(exc).__name__ in {"CaptureError", "LiveClientError", "PlaybackError"}
                                  else "Interpretation stopped. Check the selected device and backend connection.")
        finally:
            self.stop_event.set()
            self.pause_event.set()
            self.playback_cancel.set()
            if capture_thread is not None:
                capture_thread.join()
            if self._cancel_thread is not None:
                self._cancel_thread.join()
            if connection is not None:
                connection.close()
            with self._lock:
                self._connection = None
            while True:
                try:
                    self._queue.get_nowait()
                except Empty:
                    break
            self.dropped = self.captured - self.completed
            self.level_changed.emit(0)
            self.counters.emit(self.captured, self.dropped)
            if capture_summaries and capture_summaries[0] is not None and capture_summaries[0].dropped_frames:
                self.warning.emit("Audio input fell behind; incomplete audio frames were discarded.")
