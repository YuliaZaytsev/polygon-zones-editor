import json
import sqlite3
from contextlib import closing
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config

from app.config import shared_config
from app.database import API_DIR, create_database_engine, resolve_database_path

POINTS = json.dumps([{"x": 0, "y": 0}, {"x": 12.25, "y": 0}, {"x": 0, "y": 10}])
INSERT = "INSERT INTO polygons (name, points) VALUES (?, ?)"


def test_paths_independent_of_working_directory(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("DATABASE_PATH", raising=False)
    assert resolve_database_path() == API_DIR / "data/polygons.db"
    monkeypatch.setenv("DATABASE_PATH", "other/zones.db")
    assert resolve_database_path() == API_DIR / "other/zones.db"


async def test_sqlite_busy_timeout(config: Config) -> None:
    engine = create_database_engine()
    try:
        async with engine.connect() as connection:
            assert (await connection.exec_driver_sql("PRAGMA busy_timeout")).scalar_one() == 5000
    finally:
        await engine.dispose()


def test_upgrade_preserves_rows_and_enforces_unique_keys(config: Config) -> None:
    command.upgrade(config, "438470334fac")
    path = resolve_database_path()
    with closing(sqlite3.connect(path)) as db:
        db.executemany(INSERT, [("🚦", POINTS)] * 2)
        db.commit()
    command.upgrade(config, "head")
    command.check(config)
    with closing(sqlite3.connect(path)) as db:
        assert db.execute(
            "SELECT id, name, points, idempotency_key FROM polygons ORDER BY id"
        ).fetchall() == [(1, "🚦", POINTS, None), (2, "🚦", POINTS, None)]
        key = str(uuid4())
        db.execute("UPDATE polygons SET idempotency_key = ? WHERE id = 1", (key,))
        with pytest.raises(sqlite3.IntegrityError):
            db.execute("UPDATE polygons SET idempotency_key = ? WHERE id = 2", (key,))
        db.commit()
    command.downgrade(config, "438470334fac")
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT count(*) FROM polygons").fetchone() == (2,)


def test_committed_ids_are_never_reused(database: sqlite3.Connection) -> None:
    values = ("🚦" * shared_config.max_name_length, POINTS)
    previous = database.execute(INSERT, values).lastrowid
    database.commit()
    database.execute("DELETE FROM polygons")
    database.commit()
    replacement = database.execute(INSERT, values).lastrowid
    assert previous is not None and replacement is not None and replacement > previous


@pytest.mark.parametrize(
    ("name", "points"),
    [
        ("", POINTS),
        ("A" * (shared_config.max_name_length + 1), POINTS),
        ("A", "[broken"),
        ("A", "{}"),
        ("A", "[{},{}]"),
        ("A", json.dumps([{}] * (shared_config.max_vertices + 1))),
    ],
)
def test_storage_constraints(database: sqlite3.Connection, name: str, points: str) -> None:
    with pytest.raises(sqlite3.IntegrityError):
        database.execute(INSERT, (name, points))
