import asyncio
import json
import logging
import re
from typing import Annotated, Never
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Request, Response
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import MAX_SAFE_INTEGER
from app.database import get_session
from app.schemas import ErrorResponse, PolygonCreate, PolygonResponse, creation_error
from app.service import IdempotencyConflict, PolygonService

POLYGON_DELAY_SECONDS = 5
logger = logging.getLogger(__name__)
router = APIRouter()


async def polygon_delay() -> None:
    await asyncio.sleep(POLYGON_DELAY_SECONDS)


def error_response(status: int, code: str, message: str) -> JSONResponse:
    error = ErrorResponse(code=code, message=message)
    return JSONResponse(
        status_code=status,
        content=error.model_dump(exclude_none=True),
        headers={"Cache-Control": "no-store"},
    )


def reject_constant(token: str) -> Never:
    # Python's decoder otherwise accepts NaN and signed infinities as JSON.
    raise ValueError(token)


# FastAPI parses body parameters before dependencies. Read JSON in the handler
# instead so malformed requests also go through the single delay.
create_schema = PolygonCreate.model_json_schema(ref_template="#/components/schemas/{model}")
create_schema.pop("$defs")  # Point is already registered through PolygonResponse.


@router.post(
    "/api/polygons",
    dependencies=[Depends(polygon_delay)],
    status_code=201,
    response_model=PolygonResponse,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": create_schema}},
        }
    },
    responses={
        201: {"headers": {"Cache-Control": {"schema": {"type": "string", "const": "no-store"}}}},
        400: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
    },
)
async def create_polygon(
    request: Request,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    idempotency_key: Annotated[str | None, Header(description="UUID per logical save")] = None,
) -> PolygonResponse | JSONResponse:
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        return error_response(422, "invalid_request", "Expected an application/json request.")
    try:
        key = str(UUID(idempotency_key)) if idempotency_key is not None else None
    except ValueError:
        return error_response(422, "invalid_request", "Expected a UUID in Idempotency-Key.")
    try:
        body: object = json.loads(await request.body(), parse_constant=reject_constant)
    except (ValueError, RecursionError):
        return error_response(400, "invalid_json", "Malformed JSON.")
    try:
        draft = PolygonCreate.model_validate(body)
    except ValidationError as exc:
        return error_response(422, creation_error(exc, body), "Invalid polygon.")

    response.headers["Cache-Control"] = "no-store"
    try:
        return await PolygonService(session).create_polygon(draft, key)
    except IdempotencyConflict:
        return error_response(
            409, "idempotency_conflict", "Key already used for a different polygon."
        )
    except Exception as exc:
        logger.error("Failed to save polygon (%s)", type(exc).__name__)
        return error_response(500, "internal_error", "Unable to save polygon.")


@router.get(
    "/api/polygons",
    dependencies=[Depends(polygon_delay)],
    response_model=list[PolygonResponse],
    responses={
        200: {
            "description": "All saved polygons in ascending ID order, or an empty array.",
            "headers": {"Cache-Control": {"schema": {"type": "string", "const": "no-store"}}},
        },
        500: {"model": ErrorResponse, "description": "Unable to load polygons."},
    },
)
async def list_polygons(
    response: Response, session: Annotated[AsyncSession, Depends(get_session)]
) -> list[PolygonResponse] | JSONResponse:
    response.headers["Cache-Control"] = "no-store"
    try:
        return await PolygonService(session).list_polygons()
    except (SQLAlchemyError, ValueError, RuntimeError) as exc:
        # Starting an aiosqlite worker can raise RuntimeError outside SQLAlchemy.
        # JSON decoding and Pydantic validation errors can include stored data.
        logger.error("Failed to load polygons (%s)", type(exc).__name__)
        return error_response(500, "internal_error", "Unable to load polygons.")


@router.delete(
    "/api/polygons/{id}",
    dependencies=[Depends(polygon_delay)],
    status_code=204,
    responses={
        404: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
    },
)
async def delete_polygon(
    id: str, session: Annotated[AsyncSession, Depends(get_session)]
) -> Response:
    if not re.fullmatch(r"[1-9][0-9]{0,15}", id) or int(id) > MAX_SAFE_INTEGER:
        return error_response(422, "invalid_request", "Invalid polygon ID.")
    try:
        deleted = await PolygonService(session).delete_polygon(int(id))
    except (SQLAlchemyError, RuntimeError) as exc:
        logger.error("Failed to delete polygon (%s)", type(exc).__name__)
        return error_response(500, "internal_error", "Unable to delete polygon.")
    if not deleted:
        return error_response(404, "polygon_not_found", "Polygon not found.")
    return Response(status_code=204, headers={"Cache-Control": "no-store"})
