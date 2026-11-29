from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, create_model

from ml.data_loader import FEATURES

Numeric = Annotated[float, Field(strict=True, allow_inf_nan=False, ge=-1e8, le=1e8)]
Nonnegative = Annotated[float, Field(strict=True, allow_inf_nan=False, ge=0, le=1e12)]
Features = create_model(
    "TransactionFeatures",
    __config__=ConfigDict(extra="forbid"),
    **{key: (Nonnegative if key in ("Amount", "Time") else Numeric, ...) for key in FEATURES},
)


class Batch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    transactions: list[Features] = Field(min_length=1, max_length=100)


class ThresholdRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    threshold: float = Field(ge=0, le=1, allow_inf_nan=False)
    missed_fraud: float | None = Field(default=None, ge=0, le=1e7, allow_inf_nan=False)
    false_alert: float | None = Field(default=None, ge=0, le=1e7, allow_inf_nan=False)
    manual_review: float | None = Field(default=None, ge=0, le=1e7, allow_inf_nan=False)


class StreamStart(BaseModel):
    speed: float = Field(default=1, ge=.25, le=20, allow_inf_nan=False)
