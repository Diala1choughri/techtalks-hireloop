from pydantic import BaseModel
from datetime import datetime
from typing import Optional

# What we receive when creating a job
class JobCreate(BaseModel):
    company_id: int
    created_by: int
    title: str
    description: Optional[str] = None
    requirements: Optional[str] = None
    experience_level: Optional[str] = None
    location: Optional[str] = None
    employment_type: Optional[str] = None
    status: Optional[str] = "draft"

# What we receive when editing a job
class JobUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    requirements: Optional[str] = None
    experience_level: Optional[str] = None
    location: Optional[str] = None
    employment_type: Optional[str] = None
    status: Optional[str] = None

# What we send back to the user
class JobResponse(BaseModel):
    job_id: int
    company_id: int
    created_by: int
    title: str
    description: Optional[str]
    requirements: Optional[str]
    experience_level: Optional[str]
    location: Optional[str]
    employment_type: Optional[str]
    status: str
    created_at: datetime

    class Config:
        from_attributes = True