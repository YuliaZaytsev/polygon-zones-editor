FROM python:3.13.12-slim-bookworm AS build

WORKDIR /app/api
COPY --from=ghcr.io/astral-sh/uv:0.13.17 /uv /usr/local/bin/uv
COPY api/pyproject.toml api/uv.lock ./
RUN uv sync --locked --no-dev --no-cache --no-python-downloads

FROM python:3.13.12-slim-bookworm
WORKDIR /app/api
RUN install -d -o 10001 -g 10001 /data
COPY --from=build /app/api/.venv .venv/
COPY shared/config.json /app/shared/
COPY api/alembic.ini ./
COPY api/migrations/ migrations/
COPY api/app/ app/

ENV PATH="/app/api/.venv/bin:$PATH"
USER 10001:10001
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000"]
