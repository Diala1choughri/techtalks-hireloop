from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class ApplicationCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    job_id: int = Field(gt=0)
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=30)
    consent_given: bool

    @field_validator("consent_given")
    @classmethod
    def consent_must_be_true(cls, v):
        if v is not True:
            raise ValueError("consent is required")
        return v


class ApplicationStageUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    new_stage_id: int = Field(gt=0)