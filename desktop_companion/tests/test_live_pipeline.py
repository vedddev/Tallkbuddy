"""Hardware-free Phase 32 capture and worker checks."""

import os
from threading import Event, Thread
import time
from types import SimpleNamespace

import numpy as np
import pytest

from desktop_bridge.audio_devices import AudioDevice
from desktop_bridge.live_client import SpeechUnavailable
from desktop_bridge.microphone import CaptureConfig, CaptureError, encode_phrase
from desktop_companion.loopback_capture import LoopbackEndpoint, LoopbackSource, list_loopback_endpoints, select_loopback
from desktop_companion.playback import play_translated_wav


def test_loopback_discovery_and_explicit_endpoint_validation():
    class Manager:
        terminated = False

        def get_device_info_by_index(self, index):
            return {"index": index, "name": "Speakers", "defaultSampleRate": 48000,
                    "isLoopbackDevice": True}

        def get_default_wasapi_loopback(self):
            return {"index": 7}

        def get_loopback_device_info_generator(self):
            return iter([
                {"index": 7, "name": "Speakers [Loopback]", "defaultSampleRate": 48000,
                 "maxInputChannels": 2, "isLoopbackDevice": True},
                {"index": 8, "name": "Microphone", "defaultSampleRate": 48000,
                 "maxInputChannels": 1, "isLoopbackDevice": False},
            ])

        def terminate(self):
            self.terminated = True

    manager = Manager()
    endpoints = list_loopback_endpoints(SimpleNamespace(PyAudio=lambda: manager))
    assert len(endpoints) == 1 and endpoints[0].is_default
    assert select_loopback(None, endpoints).index == 7
    assert select_loopback(7, endpoints).index == 7
    with pytest.raises(CaptureError, match="unavailable"):
        select_loopback(8, endpoints)
    assert manager.terminated


def test_loopback_stereo_vad_emits_16khz_wav_and_cleans_stream():
    stop, pause = Event(), Event()
    streams = []

    class Stream:
        def __init__(self, callback):
            self.callback = callback
            self.closed = False
            self.running = False

        def start_stream(self):
            self.running = True
            def feed():
                speech = np.full((1024, 2), 0.18, dtype="<f4").tobytes()
                silence = np.zeros((1024, 2), dtype="<f4").tobytes()
                for block in [speech] * 65 + [silence] * 45:
                    if stop.is_set():
                        return
                    self.callback(block, 1024, None, 0)
                    time.sleep(0.002)
            self.feeder = Thread(target=feed)
            self.feeder.start()

        def is_active(self):
            return self.running

        def stop_stream(self):
            self.running = False
            self.feeder.join()

        def close(self):
            self.closed = True

    class Manager:
        terminated = False
        def get_device_info_by_index(self, index):
            return {"index": index, "name": "Speakers", "defaultSampleRate": 48000,
                    "isLoopbackDevice": True}

        def open(self, **kwargs):
            stream = Stream(kwargs["stream_callback"])
            streams.append(stream)
            return stream

        def terminate(self):
            self.terminated = True

    manager = Manager()
    backend = SimpleNamespace(PyAudio=lambda: manager, paFloat32=1, paContinue=0)
    phrases = []
    source = LoopbackSource(LoopbackEndpoint(7, "Speakers", 48000, 2), backend=backend)
    source.run(lambda phrase: (phrases.append(phrase), stop.set()), stop_event=stop,
               pause_event=pause)
    assert len(phrases) == 1
    assert phrases[0].wav_bytes.startswith(b"RIFF")
    import wave
    from io import BytesIO
    with wave.open(BytesIO(phrases[0].wav_bytes)) as wav:
        assert wav.getframerate() == 16000 and wav.getnchannels() == 1 and wav.getsampwidth() == 2
    assert streams[0].closed and manager.terminated


def test_loopback_startup_cancel_does_not_open_stream():
    stop = Event()
    stop.set()
    class Manager:
        terminated = False
        def get_device_info_by_index(self, index):
            raise AssertionError("No device query after cancellation")
        def open(self, **kwargs):
            raise AssertionError("Stream must not open after Stop")
        def terminate(self):
            self.terminated = True
    manager = Manager()
    source = LoopbackSource(LoopbackEndpoint(7, "Speakers", 48000, 2),
                            backend=SimpleNamespace(PyAudio=lambda: manager))
    source.run(lambda _: None, stop_event=stop, pause_event=Event())
    assert manager.terminated


def test_loopback_rejects_reassigned_index_before_stream_open():
    class Manager:
        terminated = False
        def get_device_info_by_index(self, index):
            return {"name": "Different speakers", "defaultSampleRate": 48000,
                    "isLoopbackDevice": True}
        def open(self, **kwargs):
            raise AssertionError("Wrong endpoint must never open")
        def terminate(self):
            self.terminated = True
    manager = Manager()
    source = LoopbackSource(LoopbackEndpoint(7, "Speakers", 48000, 2),
                            backend=SimpleNamespace(PyAudio=lambda: manager))
    with pytest.raises(CaptureError, match="changed"):
        source.run(lambda _: None, stop_event=Event(), pause_event=Event())
    assert manager.terminated


def test_loopback_audio_block_queue_is_bounded_and_counts_drops():
    stop = Event()
    class Stream:
        def __init__(self, callback):
            self.callback = callback
            self.closed = False
        def start_stream(self):
            data = np.zeros((1024, 2), dtype="<f4").tobytes()
            for _ in range(5):
                self.callback(data, 1024, None, 0)
        def is_active(self):
            return True
        def stop_stream(self):
            pass
        def close(self):
            self.closed = True
    class Manager:
        terminated = False
        def get_device_info_by_index(self, index):
            return {"name": "Speakers", "defaultSampleRate": 48000, "isLoopbackDevice": True}
        def open(self, **kwargs):
            self.stream = Stream(kwargs["stream_callback"])
            return self.stream
        def terminate(self):
            self.terminated = True
    manager = Manager()
    source = LoopbackSource(LoopbackEndpoint(7, "Speakers", 48000, 2),
                            backend=SimpleNamespace(PyAudio=lambda: manager, paFloat32=1, paContinue=0),
                            config=CaptureConfig(queue_blocks=1))
    summary = source.run(lambda _: pytest.fail("Silence is not speech"), stop_event=stop,
                         pause_event=Event(), on_ready=stop.set)
    assert summary.dropped_frames == 4 * 1024
    assert manager.stream.closed and manager.terminated


os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
pytest.importorskip("PySide6")
from PySide6.QtWidgets import QApplication
from desktop_companion.live_worker import LiveWorker, phrase_timing


def test_phrase_timing_uses_only_local_monotonic_durations_and_server_stages():
    from desktop_bridge.microphone import CapturedPhrase
    phrase = CapturedPhrase("phrase-1", b"RIFF", 8000.0, 1000.0, 1700.0)
    response = SimpleNamespace(submitted_at_ms=1800.0, websocket_roundtrip_ms=2100.0,
                               stt_ms=900, translation_ms=600, tts_ms=None)
    measured = phrase_timing(phrase, response, 4000.0)
    assert measured == {"capture_ms": 8000.0, "finalize_ms": 700.0, "queue_ms": 100.0,
                        "socket_roundtrip_ms": 2100.0, "stt_ms": 900,
                        "translation_ms": 600, "tts_ms": None,
                        "caption_ms": 3000.0, "playback_ms": None}
    assert phrase_timing(phrase, SimpleNamespace(), 4000.0) is None


@pytest.fixture(scope="session", autouse=True)
def keep_qt_application_alive():
    """Keep Qt's application alive while QThread tests exchange queued signals."""
    app = QApplication.instance() or QApplication([])
    yield app


def test_live_worker_captions_pause_and_cleanup():
    app = QApplication.instance() or QApplication([])
    phrase = encode_phrase(np.full(16000, 0.2, dtype=np.float32), 16000, 1000)
    class Source:
        kind = "system"
        def run(self, on_phrase, *, stop_event, pause_event, on_ready, on_level):
            on_ready()
            on_level(0.1)
            on_phrase(phrase)
            while not stop_event.wait(0.01):
                pass
    class Connection:
        target = "hi"
        closed = False
        def __enter__(self):
            return self
        def translate(self, captured):
            assert captured is phrase
            return SimpleNamespace(original="Hello", translated="नमस्ते", detected_language="en",
                                   speech_error=None, wav_bytes=None)
        def close(self):
            self.closed = True
    connection = Connection()
    worker = LiveWorker(Source(), lambda: connection)
    captions = []
    worker.caption.connect(lambda *values: captions.append(values))
    worker.start()
    deadline = time.monotonic() + 2
    while not captions and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.005)
    assert captions == [("Hello", "नमस्ते", "en", "hi")]
    worker.pause_capture()
    assert worker.pause_event.is_set()
    worker.resume_capture()
    assert not worker.pause_event.is_set()
    worker.request_stop()
    assert worker.wait(3000)
    assert connection.closed and worker.stop_event.is_set()


def test_live_worker_bounded_queue_and_duplicate_stop():
    class Source:
        kind = "microphone"
    worker = LiveWorker(Source(), lambda: None)
    phrase = encode_phrase(np.ones(1600, dtype=np.float32), 16000, 1000)
    for _ in range(5):
        worker._on_phrase(phrase)
    assert worker.captured == 5 and worker.dropped == 2 and worker._queue.qsize() == 3
    worker.request_stop()
    worker.request_stop()
    worker._on_phrase(phrase)
    assert worker.captured == 5


def test_playback_is_cancellable_and_rejects_virtual_cable():
    from io import BytesIO
    import wave
    buffer = BytesIO()
    with wave.open(buffer, "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(24000)
        output.writeframes(np.zeros(2400, dtype="<i2").tobytes())
    data = buffer.getvalue()
    physical = AudioDevice(4, "Headphones", 0, 2, 48000)
    cable = AudioDevice(5, "CABLE Input", 0, 2, 48000)
    class Stream:
        closed = False
        def __enter__(self):
            return self
        def __exit__(self, *_):
            self.closed = True
        def write(self, samples):
            assert samples.shape[1] == 2
            stop.set()
    stream = Stream()
    backend = SimpleNamespace(check_output_settings=lambda **_: None, OutputStream=lambda **_: stream)
    stop = Event()
    started = []
    assert not play_translated_wav(data, physical, stop, backend=backend,
                                   enumerator=lambda _: [physical],
                                   on_started=lambda: started.append(True))
    assert started and stream.closed
    with pytest.raises(Exception, match="virtual cable"):
        play_translated_wav(data, cable, Event(), backend=backend)
    with pytest.raises(Exception, match="changed"):
        play_translated_wav(data, physical, Event(), backend=backend,
                            enumerator=lambda _: [AudioDevice(4, "Other speakers", 0, 2, 48000)])


def test_missing_cloud_speech_retries_captions_only_before_capture():
    app = QApplication.instance() or QApplication([])
    class Source:
        kind = "microphone"
        def run(self, on_phrase, *, stop_event, pause_event, on_ready, on_level):
            on_ready()
            stop_event.set()
    class Connection:
        synthesize_speech = True
        attempts = 0
        def __enter__(self):
            self.attempts += 1
            if self.synthesize_speech:
                raise SpeechUnavailable("Speech unavailable")
            return self
        def close(self):
            pass
    connection = Connection()
    output = AudioDevice(4, "Headphones", 0, 2, 48000)
    worker = LiveWorker(Source(), lambda: connection, playback_output=output)
    notices = []
    worker.warning.connect(notices.append)
    worker.start()
    assert worker.wait(3000)
    app.processEvents()
    assert connection.attempts == 2 and not connection.synthesize_speech
    assert worker.playback_output is None
    assert any("captions only" in notice for notice in notices)


def test_stop_during_socket_startup_never_opens_capture():
    app = QApplication.instance() or QApplication([])
    entered, release = Event(), Event()
    class Source:
        kind = "microphone"
        def run(self, *_args, **_kwargs):
            pytest.fail("Capture started after cancellation")
    class Connection:
        def __enter__(self):
            entered.set()
            release.wait(2)
            return self
        def close(self):
            release.set()
    worker = LiveWorker(Source(), lambda: Connection())
    worker.start()
    assert entered.wait(2)
    worker.request_stop()
    worker.request_stop()  # duplicate Stop must not start another socket closer
    assert worker.wait(3000)
    app.processEvents()
    assert worker.stop_event.is_set()
    assert worker._cancel_thread is not None and not worker._cancel_thread.is_alive()


def test_stop_while_connection_factory_is_pending_skips_socket_and_capture():
    entered, release = Event(), Event()
    opened = []
    class Source:
        kind = "microphone"
        def run(self, *_args, **_kwargs):
            pytest.fail("Capture started after cancellation")
    class Connection:
        def __enter__(self):
            opened.append(True)
            return self
        def close(self):
            pass
    def factory():
        entered.set()
        assert release.wait(2)
        return Connection()
    worker = LiveWorker(Source(), factory)
    worker.start()
    assert entered.wait(2)
    worker.request_stop()
    release.set()
    assert worker.wait(3000)
    assert not opened
    assert worker._connection is None


def test_repeated_immediate_start_stop_releases_worker_threads():
    class Source:
        kind = "microphone"
        def run(self, *_args, **_kwargs):
            pytest.fail("Capture started after immediate Stop")
    for _ in range(10):
        worker = LiveWorker(Source(), lambda: pytest.fail("Socket started after immediate Stop"))
        worker.request_stop()
        worker.start()
        assert worker.wait(3000)
        assert not worker.isRunning()
        assert worker._connection is None


def test_late_translation_after_stop_does_not_emit_caption():
    app = QApplication.instance() or QApplication([])
    translating, release = Event(), Event()
    phrase = encode_phrase(np.ones(1600, dtype=np.float32), 16000, 1000)
    class Source:
        kind = "microphone"
        def run(self, on_phrase, *, stop_event, pause_event, on_ready, on_level):
            on_ready()
            on_phrase(phrase)
            stop_event.wait(2)
    class Connection:
        target = "hi"
        def __enter__(self):
            return self
        def translate(self, captured):
            assert captured is phrase
            translating.set()
            assert release.wait(2)
            return SimpleNamespace(original="late", translated="late", detected_language="en",
                                   speech_error=None, wav_bytes=None)
        def close(self):
            release.set()
    worker = LiveWorker(Source(), Connection)
    captions = []
    worker.caption.connect(lambda *values: captions.append(values))
    worker.start()
    assert translating.wait(2)
    worker.request_stop()
    assert worker.wait(3000)
    app.processEvents()
    assert not captions
    assert worker.completed == 0 and worker._connection is None


def test_capture_disconnect_stops_worker_without_restarting():
    app = QApplication.instance() or QApplication([])
    class Source:
        kind = "microphone"
        calls = 0
        def run(self, *_args, **kwargs):
            self.calls += 1
            kwargs["on_ready"]()
            raise CaptureError("Microphone disconnected")
    class Connection:
        def __enter__(self):
            return self
        def close(self):
            pass
    source = Source()
    worker = LiveWorker(source, lambda: Connection())
    states, warnings = [], []
    worker.state_changed.connect(states.append)
    worker.warning.connect(warnings.append)
    worker.start()
    assert worker.wait(3000)
    app.processEvents()
    assert source.calls == 1 and "disconnected" in states
    assert any("disconnected" in item for item in warnings)


def test_only_translated_wav_reaches_local_playback_and_mic_is_suppressed():
    app = QApplication.instance() or QApplication([])
    raw = encode_phrase(np.full(16000, 0.2, dtype=np.float32), 16000, 1000)
    translated_wav = b"translated-wav-for-mock"
    class Source:
        kind = "microphone"
        def run(self, on_phrase, *, stop_event, pause_event, on_ready, on_level):
            self.pause = pause_event
            on_ready()
            on_phrase(raw)
            stop_event.wait(1)
    class Connection:
        target = "hi"
        def __enter__(self):
            return self
        def translate(self, phrase):
            assert phrase.wav_bytes == raw.wav_bytes
            return SimpleNamespace(original="Hello", translated="Namaste", detected_language="en",
                                   speech_error=None, wav_bytes=translated_wav)
        def close(self):
            pass
    source = Source()
    played = []
    def playback(data, output, cancel, *, on_started):
        assert source.pause.is_set()
        assert data == translated_wav and data != raw.wav_bytes
        played.append(data)
        on_started()
        return True
    worker = LiveWorker(source, lambda: Connection(), playback_output=AudioDevice(4, "Headphones", 0, 2, 48000),
                        playback=playback)
    worker.start()
    deadline = time.monotonic() + 2
    while not played and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.005)
    worker.request_stop()
    assert worker.wait(3000)
    assert played == [translated_wav]


def test_failed_inflight_phrase_is_counted_as_discarded():
    app = QApplication.instance() or QApplication([])
    phrase = encode_phrase(np.ones(1600, dtype=np.float32), 16000, 1000)
    class Source:
        kind = "system"
        def run(self, on_phrase, *, stop_event, pause_event, on_ready, on_level):
            on_ready()
            on_phrase(phrase)
    class Connection:
        def __enter__(self):
            return self
        def translate(self, captured):
            raise RuntimeError("Mock provider failure")
        def close(self):
            pass
    worker = LiveWorker(Source(), lambda: Connection())
    worker.start()
    assert worker.wait(3000)
    app.processEvents()
    assert worker.captured == 1 and worker.completed == 0 and worker.dropped == 1
