from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from backend.app.database import get_db
from backend.app.dependencies import require_recruiter
from backend.app.models.application import Application
from backend.app.models.candidate import Candidate
from backend.app.models.job import Job
from backend.app.models.job_stage import JobStage
from backend.app.models.user import User
from backend.app.models.application_stage_history import ApplicationStageHistory
from backend.app.schemas.application import ApplicationStageUpdateRequest

router = APIRouter(prefix="/api/jobs", tags=["Job Applications"])

application_router = APIRouter(
    prefix="/api/applications",
    tags=["Applications"]
)

@router.get("/{job_id}/applications")
def get_job_applications(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_recruiter),
):
    job = db.query(Job).filter(
        Job.job_id == job_id,
        Job.company_id == current_user.company_id
    ).first()

    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")

    rows = (
        db.query(Application, Candidate, JobStage)
        .join(
            Candidate,
            Candidate.candidate_id == Application.candidate_id
        )
        .join(
            JobStage,
            (JobStage.stage_id == Application.current_stage_id)
            & (JobStage.job_id == Application.job_id)
        )
        .filter(
            Application.job_id == job_id,
            Application.company_id == current_user.company_id,
            Candidate.company_id == current_user.company_id,
        )
        .order_by(Application.applied_at.desc())
        .all()
    )

    return {
        "job_id": job.job_id,
        "job_title": job.title,
        "applications": [
            {
                "application_id": application.application_id,
                "candidate_id": candidate.candidate_id,
                "candidate_name": candidate.name,
                "candidate_email": candidate.email,
                "candidate_phone": candidate.phone,
                "applied_at": application.applied_at,
                "status": application.status,
                "current_stage_id": stage.stage_id,
                "current_stage": stage.stage_name,
            }
            for application, candidate, stage in rows
        ],
    }

@application_router.patch("/{application_id}/status")
def update_application_stage(
    application_id: int,
    request: ApplicationStageUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_recruiter),
):
    application = db.query(Application).filter(
        Application.application_id == application_id,
        Application.company_id == current_user.company_id,
    ).first()

    if application is None:
        raise HTTPException(status_code=404, detail="Application not found")

    if application.status != "active":
        raise HTTPException(
            status_code=400,
            detail="Cannot move a closed application",
        )
    new_stage = db.query(JobStage).filter(
        JobStage.stage_id == request.new_stage_id,
        JobStage.job_id == application.job_id,
    ).first()

    if new_stage is None:
        raise HTTPException(
            status_code=404,
            detail="Stage not found for this job",
        )

    if application.current_stage_id == new_stage.stage_id:
        raise HTTPException(
            status_code=400,
            detail="Application is already in this stage",
        )

    old_stage_id = application.current_stage_id

    try:
        application.current_stage_id = new_stage.stage_id

        history = ApplicationStageHistory(
            application_id=application.application_id,
            job_id=application.job_id,
            from_stage_id=old_stage_id,
            to_stage_id=new_stage.stage_id,
            moved_by=current_user.user_id,
        )

        db.add(history)
        db.commit()

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Failed to update application stage",
        )

    return {
        "message": "Application stage updated successfully",
        "application_id": application.application_id,
        "previous_stage_id": old_stage_id,
        "current_stage_id": new_stage.stage_id,
        "current_stage": new_stage.stage_name,
    }