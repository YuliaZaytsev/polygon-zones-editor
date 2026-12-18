import json
import sqlite3
from unittest.mock import AsyncMock, patch

import pytest
from httpx import AsyncClient
from sqlalchemy import Engine, event

from app.main import app
from app.router import polygon_delay

URL = "/api/polygons"
POINTS = [{"x": 120.12345678901234, "y": 350}, {"x": 440, "y": 350.875}, {"x": 390, "y": 780}]


async def test_empty_collection(client: AsyncClient) -> None:
    response = await client.get(URL)
    assert response.status_code == 200
    assert response.json() == []


async def test_writes_survive_restart(http_client: AsyncClient) -> None:
    draft = {"name": "Crossing", "points": POINTS}
    async with app.router.lifespan_context(app):
        response = await http_client.post(URL, json=draft)
        assert response.status_code == 201
        zone_id = response.json()["id"]

    async with app.router.lifespan_context(app):
        assert (await http_client.get(URL)).json() == [{"id": zone_id, **draft}]
        assert (await http_client.delete(f"{URL}/{zone_id}")).status_code == 204

    async with app.router.lifespan_context(app):
        assert (await http_client.get(URL)).json() == []


async def test_ordered_collection(client: AsyncClient, database: sqlite3.Connection) -> None:
    name = "交差点 🚦"
    database.executemany(
        "INSERT INTO polygons (id, name, points) VALUES (?, ?, ?)",
        [(17, name, json.dumps(POINTS[::-1])), (2, name, json.dumps(POINTS))],
    )
    database.commit()
    response = await client.get(URL)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == [
        {"id": 2, "name": name, "points": POINTS},
        {"id": 17, "name": name, "points": POINTS[::-1]},
    ]


@pytest.mark.parametrize(
    "invalid", [None, '[{"x":"private"},{},{}]', '[{"x":2000,"y":0},{"x":0,"y":0},{"x":1,"y":1}]']
)
async def test_no_partial_results_or_private_data(
    client: AsyncClient,
    database: sqlite3.Connection,
    invalid: str | None,
    caplog: pytest.LogCaptureFixture,
) -> None:
    if invalid is None:
        database.execute("DROP TABLE polygons")
    else:
        database.executemany(
            "INSERT INTO polygons (name, points) VALUES (?, ?)",
            [("Valid", json.dumps(POINTS)), ("Private name", invalid)],
        )
    database.commit()
    response = await client.get(URL)
    assert response.status_code == 500
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {"code": "internal_error", "message": "Unable to load polygons."}
    assert "private" not in caplog.text.lower()


@pytest.mark.parametrize(
    ("method", "path", "message"),
    [("GET", URL, "Unable to load polygons."), ("DELETE", f"{URL}/1", "Unable to delete polygon.")],
)
async def test_sqlite_worker_start_failure(
    client: AsyncClient, method: str, path: str, message: str, caplog: pytest.LogCaptureFixture
) -> None:
    with patch("aiosqlite.connect", side_effect=RuntimeError("private")):
        response = await client.request(method, path)
    assert response.status_code == 500
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {"code": "internal_error", "message": message}
    assert "RuntimeError" in caplog.text and "private" not in caplog.text


async def test_polygon_delay_awaits_five_seconds() -> None:
    with patch("app.router.asyncio.sleep", new_callable=AsyncMock) as sleep:
        await polygon_delay()

    sleep.assert_awaited_once_with(5)


async def test_one_delay_before_database_access(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    events: list[str] = []

    async def delay() -> None:
        events.append("delay")

    def checkout(*args: object) -> None:
        events.append("checkout")

    monkeypatch.setitem(app.dependency_overrides, polygon_delay, delay)
    event.listen(Engine, "checkout", checkout)
    try:
        await client.get(URL)
        assert events == ["delay", "checkout"]
        events.clear()
        await client.post(URL, json={"name": "Lane", "points": POINTS})
        assert events == ["delay", "checkout"]
        events.clear()
        await client.delete(f"{URL}/1")
        assert events == ["delay", "checkout"]
        events.clear()
        await client.delete(f"{URL}/invalid")
        await client.post(URL, json={})
        await client.post(URL, content="{", headers={"Content-Type": "application/json"})
        assert events == ["delay", "delay", "delay"]
    finally:
        event.remove(Engine, "checkout", checkout)
