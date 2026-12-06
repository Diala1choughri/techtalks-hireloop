from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List

from backend.app.database import get_db
from backend.app.models.jobs import Job
from backend.app.schemas.jobs import JobCreate, JobUpdate, JobResponse

router = APIRouter(prefix="/api/jobs", tags=["Jobs"])

# 1. GET: List open job postings
@router.get("/", response_model=List[JobResponse])
def list_open_jobs(db: Session = Depends(get_db)):
    # Look for status == "open" (based on the database check constraint)
    jobs = db.query(Job).filter(Job.status == "open").all()
    return jobs

# 2. POST: Create a new job listing
@router.post("/", response_model=JobResponse, status_code=201)
def create_job(body: JobCreate, db: Session = Depends(get_db)):
    new_job = Job(
        company_id=body.company_id,
        created_by=body.created_by,
        title=body.title,
        description=body.description,
        requirements=body.requirements,
        experience_level=body.experience_level,
        location=body.location,
        employment_type=body.employment_type,
        status=body.status
    )
    db.add(new_job)
    db.commit()
    db.refresh(new_job)
    return new_job

# 3. PATCH: Edit job details or toggle open/closed status
@router.patch("/{job_id}", response_model=JobResponse)
def update_job(job_id: int, body: JobUpdate, db: Session = Depends(get_db)):
    job = db.query(Job).filter(Job.job_id == job_id).first()
    
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
        
    update_data = body.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(job, key, value)
        
    db.commit()
    db.refresh(job)
    return job