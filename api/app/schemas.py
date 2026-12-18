from typing import Self

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator
from pydantic_core import PydanticCustomError

from app.config import MAX_SAFE_INTEGER, shared_config
from app.geometry import geometry_error


class Point(BaseModel):
    model_config = ConfigDict(frozen=True, strict=True, extra="forbid", allow_inf_nan=False)

    x: float = Field(ge=0, le=shared_config.image_width)
    y: float = Field(ge=0, le=shared_config.image_height)


class PolygonFields(BaseModel):
    model_config = ConfigDict(frozen=True, strict=True, extra="forbid")

    name: str = Field(min_length=1, max_length=shared_config.max_name_length)
    points: list[Point] = Field(
        min_length=shared_config.min_vertices, max_length=shared_config.max_vertices
    )

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        # Check before stripping so even a leading or trailing line break is invalid.
        if value and value.splitlines() != [value]:
            raise PydanticCustomError("name_line_break", "Zone names cannot contain line breaks")
        return value.strip()


class PolygonCreate(PolygonFields):
    @model_validator(mode="after")
    def check_geometry(self) -> Self:
        code = geometry_error([(p.x, p.y) for p in self.points])
        if code:
            raise PydanticCustomError(code, "Invalid polygon geometry")
        return self


def creation_error(error: ValidationError, body: object) -> str:
    """Apply the shared precedence, independent of Pydantic's traversal order."""
    errors = error.errors(include_input=False)
    kinds = {e["type"] for e in errors}
    if not isinstance(body, dict) or not isinstance(points := body.get("points"), list):
        return "invalid_request"
    if kinds & {"missing", "extra_forbidden", "model_type", "string_type", "string_unicode"}:
        return "invalid_request"
    # Pydantic may stop parsing at the limit. Structure still takes priority.
    if "too_long" in kinds and any(
        not isinstance(p, dict) or p.keys() != {"x", "y"} for p in points
    ):
        return "invalid_request"
    if "name_line_break" in kinds:
        return "name_line_break"
    if "string_too_short" in kinds:
        return "name_required"
    if "string_too_long" in kinds:
        return "name_too_long"
    # Pydantic's length error counts only successfully parsed points.
    if len(points) < shared_config.min_vertices:
        return "too_few_vertices"
    if len(points) > shared_config.max_vertices:
        return "too_many_vertices"
    if kinds & {"float_type", "finite_number"}:
        return "invalid_coordinate"
    if kinds & {"greater_than_equal", "less_than_equal"}:
        return "coordinate_out_of_bounds"
    # Only the geometry validator runs after all fields have passed.
    return errors[0]["type"] if not errors[0]["loc"] else "invalid_request"


class PolygonResponse(PolygonFields):
    id: int = Field(gt=0, le=MAX_SAFE_INTEGER)


class FieldError(BaseModel):
    model_config = ConfigDict(frozen=True, strict=True, extra="forbid")

    field: str
    message: str


class ErrorResponse(BaseModel):
    """Only public error messages belong in the response."""

    model_config = ConfigDict(frozen=True, strict=True, extra="forbid")

    code: str
    message: str
    details: list[FieldError] | None = None
