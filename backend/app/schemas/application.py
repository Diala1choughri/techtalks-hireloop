from pydantic import BaseModel, EmailStr, Field


class ApplicationCreateRequest(BaseModel):
    job_id: int
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=30)
    consent_given: bool

class ApplicationStageUpdateRequest(BaseModel):
    new_stage_id: int