from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.app.core.limiter import PUBLIC_LIMIT, limiter
from backend.app.database import get_db
from backend.app.models.candidate import Candidate
from backend.app.routers.applications import applications_payload
from backend.app.schemas.candidate import CandidateLookupRequest

from fastapi import Request
from backend.app.core.limiter import limiter, PUBLIC_LIMIT

router = APIRouter(
    prefix="/api/candidates",
    tags=["Candidates"]
)

# Fields a candidate may see about their own applications (no CV link, no history authors)
PUBLIC_STATUS_FIELDS = (
    "id",
    "job_id",
    "job_title",
    "company",
    "stage",
    "applied_at",
    "updated_at",
)

@router.post("/lookup")
@limiter.limit(PUBLIC_LIMIT)
def lookup_candidate(
    request: Request,
    body: CandidateLookupRequest,
    db: Session = Depends(get_db)
):
    # 1. Find which company owns this job
    job = db.execute(
        text("SELECT company_id FROM jobs WHERE job_id = :job_id"),
        {"job_id": body.job_id}
    ).mappings().first()

    if job is None:
        raise HTTPException(
            status_code=404,
            detail="Job not found"
        )

    # 2. Check whether this email already exists
    existing_candidate = db.query(Candidate.candidate_id).filter(
        Candidate.company_id == job["company_id"],
        Candidate.email == body.email.strip()
    ).first()

    # 3. Return the result, plus the candidate's application statuses at this company
    applications = []
    if existing_candidate is not None:
        rows = applications_payload(db, "a.candidate_id = :candidate_id",
                                    {"candidate_id": existing_candidate.candidate_id})

        applications = []

        for row in rows:
            public_application = {
                k: row[k] for k in PUBLIC_STATUS_FIELDS
            }
        
            public_application["history"] = [
                {
                    "stage": item["stage"],
                    "at": item["at"],
                }
                for item in row["history"]
            ]
        
            applications.append(public_application)
        
    return {
        "exists": existing_candidate is not None,
        "applications": applications,
    }
