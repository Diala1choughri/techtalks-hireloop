from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.dependencies import require_recruiter
from backend.app.models.job import Job
from backend.app.models.job_stage import JobStage

from backend.app.models.user import User
from backend.app.schemas.job import JobIn

router = APIRouter(prefix="/api/jobs", tags=["Jobs"])


DEFAULT_STAGES = ["Applied", "Screening", "Interview", "Offer"]
def job_to_dict(job: Job) -> dict:
    return {
        "job_id": job.job_id, "company_id": job.company_id, "title": job.title,
        "description": job.description, "requirements": job.requirements,
        "experience_level": job.experience_level, "location": job.location,
        "employment_type": job.employment_type,
        "status": job.status.capitalize(),   # frontend compares with "Open"/"Draft"/"Closed"
    }



def get_company_job(db: Session, job_id: int, user: User) -> Job:
    """Find a job inside the user's own company only."""
    job = db.query(Job).filter(Job.job_id == job_id,
                               Job.company_id == user.company_id).first()
    if job is None:
        # 404 and not 403, so people can't discover ids of other companies' jobs
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@router.post("", status_code=201)
def create_job(body: JobIn,
               user: User = Depends(require_recruiter),
               db: Session = Depends(get_db)):
    job = Job(company_id=user.company_id, created_by=user.user_id,
              **body.model_dump())
    db.add(job)
    db.flush()                                    # gives job.job_id without committing yet
    for order, name in enumerate(DEFAULT_STAGES, start=1):
        db.add(JobStage(job_id=job.job_id, stage_name=name, stage_order=order))
    db.commit()                                   # job and stages are saved together, or not at all
    db.refresh(job)
    return {"job": job_to_dict(job)}


@router.put("/{job_id}")
def update_job(job_id: int, body: JobIn,
               user: User = Depends(require_recruiter),
               db: Session = Depends(get_db)):
    job = get_company_job(db, job_id, user)
    for field, value in body.model_dump().items():
        setattr(job, field, value)
    db.commit()
    db.refresh(job)
    return {"job": job_to_dict(job)}


@router.delete("/{job_id}", status_code=204)
def delete_job(job_id: int,
               user: User = Depends(require_recruiter),
               db: Session = Depends(get_db)):
    job = get_company_job(db, job_id, user)
    try:
        db.delete(job)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409,
                            detail="This role has applications. Set its status to Closed instead.")
    return Response(status_code=204)