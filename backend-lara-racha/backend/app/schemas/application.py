from typing import Literal

from pydantic import BaseModel, ConfigDict

ApplicationStatus = Literal["Applied", "Screening", "Interview", "Offer", "Rejected"]


class ApplicationStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: ApplicationStatus