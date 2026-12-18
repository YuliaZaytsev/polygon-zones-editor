import asyncio
import json
import sqlite3
from pathlib import Path
from uuid import uuid4

import pytest
from httpx import AsyncClient

from app.config import MAX_SAFE_INTEGER, shared_config

URL = "/api/polygons"
POINTS = [{"x": 0, "y": 0}, {"x": 10.25, "y": 0}, {"x": 0, "y": 10}]
DRAFT = {"name": "West", "points": POINTS}
CASES = json.loads((Path(__file__).parents[2] / "shared/polygon-cases.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=[case["id"] for case in CASES])
async def test_creation(
    client: AsyncClient, database: sqlite3.Connection, case: dict[str, object]
) -> None:
    draft = {"name": case["name"], "points": case["points"]}
    response = await client.post(URL, json=draft)
    assert response.headers["cache-control"] == "no-store"
    stored = database.execute("SELECT id, name, points FROM polygons").fetchall()
    if case["expectedError"]:
        assert response.status_code == 422
        assert response.json()["code"] == case["expectedError"]
        assert not stored
    else:
        name = case.get("expectedName", case["name"])
        assert response.status_code == 201
        assert response.json() == {"id": 1, "name": name, "points": case["points"]}
        [(row_id, saved_name, points)] = stored
        assert (row_id, saved_name, json.loads(points)) == (1, name, case["points"])


@pytest.mark.parametrize(
    "payload",
    [
        {"id": 1, "name": "Zone", "points": []},
        {"name": "Zone", "points": [{"x": 0}]},
        {"name": "Zone", "points": [{"x": 0, "y": 0, "z": 0}]},
        {"name": "Zone", "points": [{"x": 1, "y": 0}] * (shared_config.max_vertices + 1) + [{}]},
        {"name": 123, "points": None},
    ],
)
async def test_closed_request_shape(client: AsyncClient, payload: object) -> None:
    response = await client.post(URL, json=payload)
    assert response.status_code == 422
    assert response.json()["code"] == "invalid_request"


@pytest.mark.parametrize(
    ("media", "body", "status", "code"),
    [
        ("application/json", "{", 400, "invalid_json"),
        ("application/json", '{"x":NaN}', 400, "invalid_json"),
        ("text/plain", "{", 422, "invalid_request"),
        ("text/plain", "{}", 422, "invalid_request"),
    ],
)
async def test_content_type_before_json(
    client: AsyncClient, media: str, body: str, status: int, code: str
) -> None:
    response = await client.post(URL, content=body, headers={"Content-Type": media})
    assert response.status_code == status
    assert response.json()["code"] == code


async def test_duplicate_zones_and_vertex_limit(client: AsyncClient) -> None:
    points = [{"x": i, "y": 0} for i in range(shared_config.max_vertices - 1)]
    points.append({"x": 0, "y": 1})
    draft = {"name": "Lane", "points": points}
    for row_id in (1, 2):
        response = await client.post(URL, json=draft)
        assert response.status_code == 201
        assert response.json() == {"id": row_id, **draft}
    points.append({"x": 1, "y": 1})
    response = await client.post(URL, json=draft)
    assert response.status_code == 422
    assert response.json()["code"] == "too_many_vertices"
    assert len((await client.get(URL)).json()) == 2


@pytest.mark.parametrize("failure", ["response", "commit"])
async def test_rollback(client: AsyncClient, database: sqlite3.Connection, failure: str) -> None:
    if failure == "response":
        # The generated ID cannot be represented safely by the browser.
        database.execute("INSERT INTO sqlite_sequence VALUES ('polygons', ?)", (MAX_SAFE_INTEGER,))
    else:
        # The insert succeeds, but SQLite checks this foreign key at commit.
        database.executescript("""
            CREATE TABLE guard (id REFERENCES polygons(id) DEFERRABLE INITIALLY DEFERRED);
            CREATE TRIGGER fail_commit AFTER INSERT ON polygons BEGIN
              INSERT INTO guard VALUES (-1);
            END;
        """)
    database.commit()
    headers = {"Idempotency-Key": str(uuid4())}
    response = await client.post(URL, json=DRAFT, headers=headers)
    assert response.status_code == 500
    assert response.json() == {"code": "internal_error", "message": "Unable to save polygon."}
    assert database.execute("SELECT * FROM polygons").fetchall() == []

    if failure == "response":
        database.execute("DELETE FROM sqlite_sequence WHERE name = 'polygons'")
    else:
        database.execute("DROP TRIGGER fail_commit")
    database.commit()
    retry = await client.post(URL, json=DRAFT, headers=headers)
    assert retry.status_code == 201
    assert (await client.get(URL)).json() == [retry.json()]


async def test_concurrent_replays_and_new_save(client: AsyncClient) -> None:
    headers = {"Idempotency-Key": str(uuid4())}
    first, second = await asyncio.gather(
        client.post(URL, json=DRAFT, headers=headers),
        client.post(URL, json=DRAFT, headers=headers),
    )
    assert first.status_code == second.status_code == 201
    assert first.json() == second.json() == {"id": 1, **DRAFT}
    replay = await client.post(URL, json={**DRAFT, "name": " West "}, headers=headers)
    assert replay.status_code == 201 and replay.json() == first.json()
    other = await client.post(URL, json=DRAFT, headers={"Idempotency-Key": str(uuid4())})
    assert other.status_code == 201 and other.json()["id"] != 1
    assert (await client.get(URL)).json() == [first.json(), other.json()]


@pytest.mark.parametrize("change", [{"name": "East"}, {"points": POINTS[::-1]}])
async def test_key_conflict_never_overwrites(
    client: AsyncClient, change: dict[str, object]
) -> None:
    headers = {"Idempotency-Key": str(uuid4())}
    first = await client.post(URL, json=DRAFT, headers=headers)
    conflict = await client.post(URL, json={**DRAFT, **change}, headers=headers)
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "idempotency_conflict"
    assert (await client.get(URL)).json() == [first.json()]


async def test_invalid_key(client: AsyncClient) -> None:
    response = await client.post(URL, json=DRAFT, headers={"Idempotency-Key": "invalid"})
    assert response.status_code == 422
    assert response.json()["code"] == "invalid_request"
    assert (await client.get(URL)).json() == []
