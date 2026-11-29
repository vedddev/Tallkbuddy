"""Opt-in, in-process load probe. Uses SQLite and a fake AI provider only.

Run from backend/: python -m scripts.load_probe --requests 20 --concurrency 2
The numbers describe this local process, not production capacity.
"""

import argparse
import atexit
import asyncio
import json
import statistics
import time
import tracemalloc
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from uuid import uuid4
from uuid import UUID

from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.ai.service import AIService, get_ai_service
from app.auth.security import CSRF_COOKIE_NAME
from app.core.config import Settings
from app.db.base import Base
from app.db.session import get_db_session
from app.main import create_app


class FakeCompletions:
    async def create(self, **kwargs):
        system = kwargs["messages"][0]["content"]
        if "meeting transcript" in system:
            content = json.dumps({
                "meeting_title": "Test meeting", "executive_summary": "A test phrase was discussed.",
                "executive_summary_references": [1], "key_points": [], "decisions": [],
                "action_items": [], "unresolved_questions": [], "recommendations": [],
            })
        else:
            content = "नमस्ते"
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content), finish_reason="stop")], usage=None)


def percentile(values: list[float], fraction: float) -> float:
    values = sorted(values)
    position = (len(values) - 1) * fraction
    lower = int(position)
    return values[lower] + (values[min(lower + 1, len(values) - 1)] - values[lower]) * (position - lower)


def measure(name: str, count: int, workers: int, call) -> dict[str, object]:
    began = time.perf_counter()
    cpu_began = time.process_time()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        results = list(pool.map(lambda _: call(), range(count)))
    elapsed = time.perf_counter() - began
    durations = [duration for _, duration in results]
    cpu_seconds = time.process_time() - cpu_began
    return {
        "scenario": name, "requests": count, "concurrency": workers,
        "requests_per_second": round(count / elapsed, 2),
        "average_ms": round(statistics.mean(durations), 2),
        "p95_ms": round(percentile(durations, .95), 2),
        "p99_ms": round(percentile(durations, .99), 2),
        "error_rate": round(sum(status >= 400 for status, _ in results) / count, 3),
        "process_cpu_seconds": round(cpu_seconds, 3),
        "process_cpu_percent_one_core": round(100 * cpu_seconds / elapsed, 1),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--requests", type=int, default=20)
    parser.add_argument("--concurrency", type=int, default=2)
    args = parser.parse_args()
    if not 1 <= args.requests <= 1000 or not 1 <= args.concurrency <= 16:
        parser.error("requests must be 1..1000 and concurrency 1..16")

    settings = Settings(_env_file=None, app_env="test", database_url=None, groq_api_key="test-only", log_level="ERROR",
                        auth_login_rate_limit=1000, auth_register_rate_limit=1000,
                        meeting_rate_limit=60, meeting_max_concurrent_requests=16,
                        ws_max_connections_per_user=16)
    app = create_app(settings)
    temporary = TemporaryDirectory(prefix="talkbuddy_load_")
    atexit.register(temporary.cleanup)
    database_path = (Path(temporary.name) / "isolated.db").as_posix()
    engine = create_async_engine(f"sqlite+aiosqlite:///{database_path}")
    maker = async_sessionmaker(engine, expire_on_commit=False)

    async def session():
        async with maker() as db:
            try:
                yield db
            except Exception:
                await db.rollback()
                raise

    async def fake_ai():
        client = SimpleNamespace(chat=SimpleNamespace(completions=FakeCompletions()))
        yield AIService(client, settings, app.state.ai_provider_slots, app.state.metrics)

    app.dependency_overrides[get_db_session] = session
    app.dependency_overrides[get_ai_service] = fake_ai

    def timed(call):
        began = time.perf_counter()
        response = call()
        return response.status_code, (time.perf_counter() - began) * 1000

    tracemalloc.start()
    with TestClient(app) as client:
        async def setup():
            async with engine.begin() as connection:
                await connection.run_sync(Base.metadata.create_all)
        client.portal.call(setup)
        email = f"load-{uuid4().hex}@example.com"
        register = client.post("/api/auth/register", json={"name": "Load Probe", "email": email, "password": "test-only-long-password"})
        login = client.post("/api/auth/login", json={"email": email, "password": "test-only-long-password"})
        if register.status_code != 201 or login.status_code != 200:
            raise RuntimeError(f"Test-only authentication setup failed: {register.status_code}/{login.status_code}")
        csrf = client.cookies.get(CSRF_COOKIE_NAME)
        headers = {"X-CSRF-Token": csrf}
        glossary = client.post("/api/glossary", json={"source_term": "API", "preferred_translation": "API", "case_sensitive": False}, headers=headers)
        if glossary.status_code != 201:
            raise RuntimeError(f"Test-only glossary setup failed: {glossary.status_code}")
        snapshot = {"session_id": str(uuid4()), "selection": "original", "summary_language": "hi", "phrases": [
            {"order": 1, "original": "Hello meeting", "target_language": "hi", "is_final": True},
        ]}
        def login_call():
            response = client.post("/api/auth/login", json={"email": email, "password": "test-only-long-password"})
            if response.status_code == 200:
                # Each login rotates the session and its CSRF cookie.
                headers["X-CSRF-Token"] = client.cookies.get(CSRF_COOKIE_NAME)
            return response

        scenarios = [
            ("registration", 1, lambda: timed(lambda: client.post("/api/auth/register", json={
                "name": "Load Probe", "email": f"load-{uuid4().hex}@example.com", "password": "test-only-long-password",
            }))),
            ("login", 1, lambda: timed(login_call)),
            ("health", args.concurrency, lambda: timed(lambda: client.get("/api/health"))),
            ("history", 1, lambda: timed(lambda: client.get("/api/history"))),
            ("glossary", 1, lambda: timed(lambda: client.get("/api/glossary"))),
            ("translation_mocked", 1, lambda: timed(lambda: client.post("/api/ai/translate", json={"text": "Hello", "target_language": "hi"}, headers=headers))),
            ("meeting_mocked", 1, lambda: timed(lambda: client.post("/api/meetings/summarize", json=snapshot, headers=headers))),
        ]
        reports = [measure(name, args.requests, workers, call) for name, workers, call in scenarios]

        def websocket_probe():
            began = time.perf_counter()
            with client.websocket_connect("/ws/translate", headers={"origin": "http://testserver"}) as socket:
                socket.send_json({"type": "start", "target_language": "hi", "audio_format": "wav"})
                response = socket.receive_json()
                if response.get("type") != "ready":
                    raise RuntimeError("WebSocket did not become ready")
                socket.send_json({"type": "stop"})
            return 200, (time.perf_counter() - began) * 1000

        # The SQLite probe cannot model concurrent PostgreSQL session lookups.
        # Keep cookie/Origin/connection handling real, but stub those lookups here.
        user_id = UUID(login.json()["id"])
        with patch("app.ws.translate._active_user_id", new=AsyncMock(return_value=user_id)), \
             patch("app.ws.translate.load_entries", new=AsyncMock(return_value=[])):
            reports.append(measure("websocket_handshake_mocked_db", args.requests, min(args.concurrency, 2), websocket_probe))
        _, peak = tracemalloc.get_traced_memory()
        counts = app.state.metrics.snapshot()["counts"]
        print(json.dumps({"mode": "in_process_mocked", "provider_calls": "fake_only",
                          "peak_python_allocations_mb": round(peak / 1024 / 1024, 2),
                          "active_websockets_after": counts.get("ws_active", 0),
                          "database_connections_checked_out_after": engine.pool.checkedout(),
                          "results": reports}, indent=2))
        async def finish():
            deadline = asyncio.get_running_loop().time() + 5
            while engine.pool.checkedout() and asyncio.get_running_loop().time() < deadline:
                await asyncio.sleep(.05)
            if engine.pool.checkedout():
                raise RuntimeError("Load probe leaked a database connection")
            await engine.dispose()
        client.portal.call(finish)
    app.dependency_overrides.clear()
    temporary.cleanup()
    atexit.unregister(temporary.cleanup)


if __name__ == "__main__":
    main()
