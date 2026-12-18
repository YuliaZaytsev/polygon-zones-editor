"""Deduplicate keyed creates without changing existing polygons."""

import sqlalchemy as sa
from alembic import op

revision = "26f03407d6a2"
down_revision = "438470334fac"


def upgrade() -> None:
    op.add_column("polygons", sa.Column("idempotency_key", sa.String(36), nullable=True))
    op.create_index("ix_polygons_idempotency_key", "polygons", ["idempotency_key"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_polygons_idempotency_key", table_name="polygons")
    op.drop_column("polygons", "idempotency_key")
