from pydantic import BaseModel, EmailStr
from pydantic import BaseModel, ConfigDict, EmailStr, Field

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class SignupRequest(BaseModel):
    email: EmailStr
    password: str
    name: str




from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class RegisterCompanyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    company_name: str | None = Field(default=None, min_length=2, max_length=150)
    industry: str | None = Field(default=None, max_length=100)
    # Sent by the current frontend form. Accepted but IGNORED: a self-registered
    # user is always "hr" in a new company (see register_company).
    role: str | None = Field(default=None, max_length=30, exclude=True)

    @field_validator("company_name", "industry", mode="before")
    @classmethod
    def blank_to_none(cls, v):
        if isinstance(v, str) and not v.strip():
            return None
        return v