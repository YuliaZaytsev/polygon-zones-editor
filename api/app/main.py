from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.database import create_database_engine
from app.router import router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    engine = create_database_engine()
    try:
        app.state.session_factory = async_sessionmaker(engine, expire_on_commit=False)
        yield
    finally:
        app.state.session_factory = None
        await engine.dispose()


app = FastAPI(title="Polygon Zones API", openapi_url="/api/openapi.json", lifespan=lifespan)
app.include_router(router)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
