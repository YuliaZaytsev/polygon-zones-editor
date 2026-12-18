from sqlalchemy import delete, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Polygon, StoredPoint


class PolygonRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_all(self) -> list[Polygon]:
        result = await self._session.scalars(select(Polygon).order_by(Polygon.id.asc()))
        return list(result)

    async def delete_by_id(self, polygon_id: int) -> bool:
        statement = delete(Polygon).where(Polygon.id == polygon_id).returning(Polygon.id)
        return await self._session.scalar(statement) is not None

    async def insert_or_get(self, name: str, points: list[StoredPoint], key: str | None) -> Polygon:
        # Insert first so the unique index serializes concurrent requests for the same key.
        statement = (
            insert(Polygon)
            .values(name=name, points=points, idempotency_key=key)
            .on_conflict_do_nothing(index_elements=[Polygon.idempotency_key])
            .returning(Polygon)
        )
        created = await self._session.scalar(statement)
        if created is not None:
            return created
        existing = await self._session.scalars(
            select(Polygon).where(Polygon.idempotency_key == key)
        )
        return existing.one()
