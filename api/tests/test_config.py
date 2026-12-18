import pytest
from pydantic import ValidationError

from app.config import SharedConfig, shared_config


@pytest.mark.parametrize("change", [{"imageWidth": 0}, {"minVertices": 2}, {"maxVertices": 2}])
def test_invalid_limits(change: dict[str, int]) -> None:
    with pytest.raises(ValidationError):
        SharedConfig.model_validate({**shared_config.model_dump(by_alias=True), **change})


def test_integral_json_numbers_match_browser() -> None:
    settings = shared_config.model_dump(by_alias=True)
    settings["imageWidth"] = float(shared_config.image_width)
    assert SharedConfig.model_validate(settings) == shared_config
