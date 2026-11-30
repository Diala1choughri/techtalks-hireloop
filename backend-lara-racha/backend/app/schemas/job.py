from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class JobIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: str = Field(min_length=3, max_length=150)
    description: str | None = Field(default=None, max_length=5000)
    requirements: str | None = Field(default=None, max_length=5000)
    experience_level: str | None = Field(default=None, max_length=50)
    location: str | None = Field(default=None, max_length=120)
    employment_type: str | None = Field(default=None, max_length=50)
    status: Literal["draft", "open", "closed"] = "draft"

    @field_validator("status", mode="before")
    @classmethod
    def lowercase_status(cls, v):
        # the frontend sends "Open", the database stores "open"
        return v.strip().lower() if isinstance(v, str) else v