from pathlib import Path
from typing import Annotated, Self

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, PositiveInt, model_validator
from pydantic.alias_generators import to_camel

MAX_SAFE_INTEGER = 9_007_199_254_740_991


def integral_number(value: object) -> object:
    # JSON numbers such as 3.0 are integers in the browser.
    return int(value) if isinstance(value, float) and value.is_integer() else value


ConfigInt = Annotated[PositiveInt, Field(le=MAX_SAFE_INTEGER), BeforeValidator(integral_number)]


class SharedConfig(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, strict=True, extra="forbid", frozen=True)

    image_width: ConfigInt
    image_height: ConfigInt
    min_vertices: ConfigInt = Field(ge=3)
    max_vertices: ConfigInt
    max_name_length: ConfigInt

    @model_validator(mode="after")
    def check_vertex_limits(self) -> Self:
        if self.min_vertices > self.max_vertices:
            raise ValueError("minVertices must not exceed maxVertices")
        return self


config_path = Path(__file__).resolve().parents[2] / "shared" / "config.json"
shared_config = SharedConfig.model_validate_json(config_path.read_bytes())
