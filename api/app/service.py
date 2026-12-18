from sqlalchemy.ext.asyncio import AsyncSession

from app.repository import PolygonRepository
from app.schemas import PolygonCreate, PolygonResponse


class IdempotencyConflict(Exception):
    pass


class PolygonService:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._repository = PolygonRepository(session)

    async def create_polygon(self, draft: PolygonCreate, key: str | None) -> PolygonResponse:
        async with self._session.begin():
            polygon = await self._repository.insert_or_get(
                draft.name, [{"x": p.x, "y": p.y} for p in draft.points], key
            )
            saved = PolygonResponse.model_validate(polygon, from_attributes=True)
            if saved.name != draft.name or saved.points != draft.points:
                raise IdempotencyConflict
            return saved

    async def list_polygons(self) -> list[PolygonResponse]:
        polygons = await self._repository.list_all()
        return [
            PolygonResponse.model_validate(polygon, from_attributes=True) for polygon in polygons
        ]

    async def delete_polygon(self, polygon_id: int) -> bool:
        async with self._session.begin():
            return await self._repository.delete_by_id(polygon_id)
