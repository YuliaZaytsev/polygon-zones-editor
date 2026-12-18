import sqlite3
from collections.abc import AsyncIterator, Iterator
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from httpx import ASGITransport, AsyncClient

from app.database import resolve_database_path
from app.main import app
from app.router import polygon_delay


@pytest.fixture
def config(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Config:
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "data" / "zones.db"))
    return Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))


@pytest.fixture
def database(config: Config) -> Iterator[sqlite3.Connection]:
    command.upgrade(config, "head")
    with closing(sqlite3.connect(resolve_database_path())) as connection:
        yield connection


@pytest.fixture
async def http_client(
    database: sqlite3.Connection, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[AsyncClient]:
    async def fast_delay() -> None:
        pass

    monkeypatch.setitem(app.dependency_overrides, polygon_delay, fast_delay)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as http:
        yield http


@pytest.fixture
async def client(http_client: AsyncClient) -> AsyncIterator[AsyncClient]:
    async with app.router.lifespan_context(app):
        yield http_client
