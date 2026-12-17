"""Private beta process-local connection capacity stays bounded."""

import asyncio
from uuid import uuid4

from app.ws.limits import ConnectionRegistry


def test_global_websocket_cap_releases_slots_and_ignores_duplicate_release() -> None:
    async def check() -> None:
        registry = ConnectionRegistry(max_per_user=2, max_total=2)
        first, second, third = uuid4(), uuid4(), uuid4()
        assert await registry.acquire(first)
        assert await registry.acquire(second)
        assert not await registry.acquire(third)
        await registry.release(first)
        await registry.release(first)
        assert await registry.acquire(third)
        assert not await registry.acquire(first)
        await registry.release(second)
        await registry.release(third)
        assert await registry.acquire(first)

    asyncio.run(check())
