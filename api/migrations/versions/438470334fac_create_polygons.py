"""create_polygons

Revision ID: 438470334fac
Revises:
Create Date: 2026-12-18 01:32:19.543813

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "438470334fac"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "polygons",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("points", sa.JSON(), nullable=False),
        # Count past embedded NULs without changing the stored text.
        sa.CheckConstraint(
            r"length(json_extract(replace(json_quote(name), '\u0000', '\u0001'), '$')) "
            "BETWEEN 1 AND 80",
            name="ck_polygons_name_length",
        ),
        sa.CheckConstraint(
            "json_valid(points) AND instr(points, char(0)) = 0",
            name="ck_polygons_points_valid_json",
        ),
        sa.CheckConstraint(
            "CASE WHEN json_valid(points) THEN json_type(points) = 'array' ELSE 0 END",
            name="ck_polygons_points_array",
        ),
        sa.CheckConstraint(
            "CASE WHEN json_valid(points) THEN json_array_length(points) BETWEEN 3 AND 100 ELSE 0 END",
            name="ck_polygons_vertex_count",
        ),
        sa.PrimaryKeyConstraint("id"),
        sqlite_autoincrement=True,
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("polygons")
