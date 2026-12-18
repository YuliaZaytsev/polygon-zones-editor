from typing import TypedDict

from sqlalchemy import JSON, CheckConstraint, String
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.config import shared_config


class Base(DeclarativeBase):
    pass


class StoredPoint(TypedDict):
    x: float
    y: float


class Polygon(Base):
    __tablename__ = "polygons"
    __table_args__ = (
        # SQLite length() stops at NUL. Substitute another single code point
        # in a JSON-escaped copy for counting only, leaving the stored name intact.
        CheckConstraint(
            r"length(json_extract(replace(json_quote(name), '\u0000', '\u0001'), '$')) "
            f"BETWEEN 1 AND {shared_config.max_name_length}",
            name="ck_polygons_name_length",
        ),
        # json_valid() can ignore trailing bytes after a raw NUL.
        CheckConstraint(
            "json_valid(points) AND instr(points, char(0)) = 0",
            name="ck_polygons_points_valid_json",
        ),
        # SQLite can evaluate checks in any order. Only inspect well-formed JSON.
        CheckConstraint(
            "CASE WHEN json_valid(points) THEN json_type(points) = 'array' ELSE 0 END",
            name="ck_polygons_points_array",
        ),
        CheckConstraint(
            "CASE WHEN json_valid(points) THEN json_array_length(points) "
            f"BETWEEN {shared_config.min_vertices} AND {shared_config.max_vertices} ELSE 0 END",
            name="ck_polygons_vertex_count",
        ),
        {"sqlite_autoincrement": True},
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(shared_config.max_name_length))
    points: Mapped[list[StoredPoint]] = mapped_column(JSON)
    idempotency_key: Mapped[str | None] = mapped_column(String(36), unique=True, index=True)
