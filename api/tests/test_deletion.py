import asyncio
import sqlite3
from uuid import uuid4

import pytest
from httpx import AsyncClient

from app.config import MAX_SAFE_INTEGER

URL = "/api/polygons"
DRAFT = {"name": "West", "points": [{"x": 0, "y": 0}, {"x": 10, "y": 0}, {"x": 0, "y": 10}]}


async def test_concurrent_deletes_and_stale_id(client: AsyncClient) -> None:
    headers = {"Idempotency-Key": str(uuid4())}
    first = (await client.post(URL, json=DRAFT, headers=headers)).json()
    path = f"{URL}/{first['id']}"
    responses = await asyncio.gather(client.delete(path), client.delete(path))
    success, missing = sorted(responses, key=lambda r: r.status_code)
    assert success.status_code == 204 and success.content == b""
    assert success.headers["cache-control"] == missing.headers["cache-control"] == "no-store"
    assert missing.status_code == 404
    assert missing.json() == {"code": "polygon_not_found", "message": "Polygon not found."}

    # Deleting the row also releases its save key, but never its ID.
    replacement = (await client.post(URL, json=DRAFT, headers=headers)).json()
    assert replacement["id"] > first["id"]
    assert (await client.delete(path)).status_code == 404
    assert (await client.get(URL)).json() == [replacement]


@pytest.mark.parametrize("invalid", ["0", "-1", "1.0", "abc", str(MAX_SAFE_INTEGER + 1)])
async def test_invalid_id(client: AsyncClient, invalid: str) -> None:
    response = await client.delete(f"{URL}/{invalid}")
    assert response.status_code == 422
    assert response.json()["code"] == "invalid_request"


async def test_delete_commit_failure(client: AsyncClient, database: sqlite3.Connection) -> None:
    saved = (await client.post(URL, json=DRAFT)).json()
    database.executescript("""
        CREATE TABLE guard (id REFERENCES polygons(id) DEFERRABLE INITIALLY DEFERRED);
        INSERT INTO guard SELECT id FROM polygons;
    """)
    path = f"{URL}/{saved['id']}"
    response = await client.delete(path)
    assert response.status_code == 500
    assert response.json() == {"code": "internal_error", "message": "Unable to delete polygon."}
    assert (await client.get(URL)).json() == [saved]
    database.execute("DROP TABLE guard")
    assert (await client.delete(path)).status_code == 204
    assert database.execute("SELECT id FROM polygons").fetchall() == []
