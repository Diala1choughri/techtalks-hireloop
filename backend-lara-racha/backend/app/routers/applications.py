"""Applications: public apply with CV, recruiter pipeline (Kanban) and CV download.

Ported from the root backend/ (feature/lara-application-pipeline) so the frontend
talks to a single API that also has auth, RBAC, CORS and rate limits.
"""
import zipfile
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import EmailStr
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.core.limiter import PUBLIC_LIMIT, limiter
from backend.app.database import get_db
from backend.app.dependencies import get_current_user, require_recruiter
from backend.app.models.application import Application
from backend.app.models.candidate import Candidate
from backend.app.models.job import Job
from backend.app.models.job_stage import JobStage
from backend.app.models.user import User
from backend.app.models.application_stage_history import ApplicationStageHistory
from backend.app.schemas.application import ApplicationStatusUpdate

router = APIRouter(prefix="/api/applications", tags=["Applications"])

# Private CV storage (never served as static files). Paths in the database are
# relative to this folder, optionally prefixed with "private_uploads/".
STORAGE_ROOT = (Path(__file__).resolve().parents[3] / "private_uploads").resolve()
STORAGE_ROOT.mkdir(parents=True, exist_ok=True)

MAX_CV_SIZE = 5 * 1024 * 1024  # 5 MB
CV_MEDIA_TYPES = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}

# Kanban columns shown by the frontend
COLUMNS = ("Applied", "Screening", "Interview", "Offer")
REJECTED = "Rejected"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def stage_column(stage_name: str, stage_order: int, max_order: int) -> str:
    """Map a job-specific stage (e.g. 'Phone screen') to a Kanban column."""
    name = stage_name.lower()
    if "offer" in name:
        return "Offer"
    if "interview" in name:
        return "Interview"
    if "screen" in name:
        return "Screening"
    if "appl" in name or stage_order == 1:
        return "Applied"
    return "Offer" if stage_order == max_order else "Screening"


def job_stages(db: Session, job_id: int) -> list[JobStage]:
    return (db.query(JobStage).filter(JobStage.job_id == job_id)
            .order_by(JobStage.stage_order.asc()).all())


def application_column(app_status: str, final_decision: str | None,
                       stage: JobStage, max_order: int) -> str:
    if app_status == "closed" and final_decision == "rejected":
        return REJECTED
    return stage_column(stage.stage_name, stage.stage_order, max_order)


def cv_path(stored: str) -> Path:
    """Resolve a stored cv_file_path inside STORAGE_ROOT (no path traversal)."""
    rel = Path(stored)
    if rel.parts and rel.parts[0] == "private_uploads":
        rel = Path(*rel.parts[1:])
    full = (STORAGE_ROOT / rel).resolve()
    if not full.is_relative_to(STORAGE_ROOT):
        raise HTTPException(status_code=404, detail="CV file not found")
    return full


def validate_cv(filename: str, content: bytes) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in CV_MEDIA_TYPES:
        raise HTTPException(status_code=400, detail="Only PDF and DOCX files are allowed.")
    if ext == ".pdf" and not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="The uploaded file is not a valid PDF.")
    if ext == ".docx":
        try:
            with zipfile.ZipFile(BytesIO(content)) as docx:
                names = docx.namelist()
        except zipfile.BadZipFile:
            names = []
        if "[Content_Types].xml" not in names or "word/document.xml" not in names:
            raise HTTPException(status_code=400, detail="The uploaded file is not a valid DOCX.")
    return ext


def applications_payload(db: Session, where: str, params: dict) -> list[dict]:
    """Applications with candidate, job, stage, Kanban column, CV info and history."""
    rows = db.execute(text(f"""
        SELECT a.application_id, a.job_id, a.status, a.final_decision, a.applied_at,
               a.cv_file_path, c.candidate_id, c.name, c.email, c.phone,
               j.title AS job_title, co.name AS company_name,
               s.stage_id, s.stage_name, s.stage_order,
               (SELECT MAX(stage_order) FROM job_stages WHERE job_id = a.job_id) AS max_order,
               (SELECT MAX(moved_at) FROM application_stage_history h
                 WHERE h.application_id = a.application_id) AS updated_at
        FROM applications a
        JOIN candidates c ON c.candidate_id = a.candidate_id
        JOIN jobs j       ON j.job_id = a.job_id
        JOIN companies co ON co.company_id = a.company_id
        JOIN job_stages s ON s.stage_id = a.current_stage_id
        WHERE {where}
        ORDER BY a.applied_at DESC, a.application_id DESC
    """), params).mappings().all()

    ids = [r["application_id"] for r in rows]
    history: dict[int, list[dict]] = {i: [] for i in ids}
    if ids:
        for h in db.execute(text("""
            SELECT h.application_id, h.moved_at, s.stage_name, u.name AS moved_by
            FROM application_stage_history h
            JOIN job_stages s ON s.stage_id = h.to_stage_id
            LEFT JOIN users u ON u.user_id = h.moved_by
            WHERE h.application_id = ANY(:ids)
            ORDER BY h.moved_at ASC, h.history_id ASC
        """), {"ids": ids}).mappings():
            history[h["application_id"]].append({
                "stage": h["stage_name"],
                "at": h["moved_at"].date().isoformat(),
                "note": f"Moved to {h['stage_name']}" + (f" by {h['moved_by']}" if h["moved_by"] else ""),
            })

    result = []
    for r in rows:
        stage = JobStage(stage_name=r["stage_name"], stage_order=r["stage_order"])
        column = application_column(r["status"], r["final_decision"], stage, r["max_order"])
        ext = Path(r["cv_file_path"]).suffix.lower() or ".pdf"
        result.append({
            "id": r["application_id"],
            "application_id": r["application_id"],
            "candidate_id": r["candidate_id"],
            "name": r["name"],
            "email": r["email"],
            "phone": r["phone"],
            "job_id": r["job_id"],
            "job_title": r["job_title"],
            "company": r["company_name"],
            "stage": column,
            "stage_name": r["stage_name"],
            "application_status": r["status"],
            "final_decision": r["final_decision"],
            "applied_at": r["applied_at"].date().isoformat(),
            "updated_at": (r["updated_at"] or r["applied_at"]).date().isoformat(),
            "cv_name": f"{r['name'].replace(' ', '_')}_CV{ext}",
            "cv_url": f"/api/applications/{r['application_id']}/cv",
            "history": history[r["application_id"]],
        })
    return result


# ---------------------------------------------------------------------------
# Public: apply with CV
# ---------------------------------------------------------------------------
@router.post("", status_code=201)
@limiter.limit(PUBLIC_LIMIT)
async def create_application(
    request: Request,
    job_id: int = Form(...),
    name: str = Form(...),
    email: EmailStr = Form(...),
    phone: str | None = Form(None),
    consent_given: bool = Form(...),
    cv_file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    content = await cv_file.read(MAX_CV_SIZE + 1)
    if len(content) > MAX_CV_SIZE:
        raise HTTPException(status_code=413, detail="CV file must not exceed 5 MB.")
    if not content:
        raise HTTPException(status_code=400, detail="CV file cannot be empty.")
    ext = validate_cv(cv_file.filename or "", content)

    name = name.strip()
    email = email.strip().lower()
    phone = (phone or "").strip() or None
    if not 2 <= len(name) <= 120:
        raise HTTPException(status_code=400, detail="Name must be between 2 and 120 characters.")
    if phone and len(phone) > 30:
        raise HTTPException(status_code=400, detail="Phone number must not exceed 30 characters.")
    if not consent_given:
        raise HTTPException(status_code=400, detail="You must provide consent before applying.")

    job = db.query(Job).filter(Job.job_id == job_id).first()
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    if job.status != "open":
        raise HTTPException(status_code=400, detail="This job is not currently accepting applications.")

    stages = job_stages(db, job.job_id)
    if not stages:
        raise HTTPException(status_code=409, detail="This job does not have an application pipeline yet.")
    first_stage = stages[0]

    candidate = db.query(Candidate).filter(Candidate.company_id == job.company_id,
                                           Candidate.email == email).first()
    if candidate is not None and db.query(Application).filter(
            Application.candidate_id == candidate.candidate_id,
            Application.job_id == job.job_id).first() is not None:
        raise HTTPException(status_code=409, detail="You have already applied for this job.")

    if candidate is None:
        candidate = Candidate(company_id=job.company_id, name=name, email=email, phone=phone)
        db.add(candidate)
        db.flush()

    stored_name = f"{uuid4()}{ext}"
    file_path = STORAGE_ROOT / stored_name
    try:
        file_path.write_bytes(content)
    except OSError:
        raise HTTPException(status_code=500, detail="Could not save the uploaded CV.")

    try:
        application = Application(
            company_id=job.company_id, candidate_id=candidate.candidate_id, job_id=job.job_id,
            current_stage_id=first_stage.stage_id,
            cv_file_path=f"private_uploads/{stored_name}",
            consent_given=True, consent_at=datetime.now(timezone.utc),
        )
        db.add(application)
        db.flush()
        db.add(ApplicationStageHistory(application_id=application.application_id,
                                       job_id=job.job_id, from_stage_id=None,
                                       to_stage_id=first_stage.stage_id, moved_by=None))
        db.commit()
    except IntegrityError:
        db.rollback()
        file_path.unlink(missing_ok=True)
        raise HTTPException(status_code=409, detail="You have already applied for this job.")
    except Exception:
        db.rollback()
        file_path.unlink(missing_ok=True)
        raise

    return {
        "message": "Application submitted successfully.",
        "application_id": application.application_id,
        "current_stage": first_stage.stage_name,
    }


# ---------------------------------------------------------------------------
# Staff: pipeline list, stage moves, CV download
# ---------------------------------------------------------------------------
@router.get("")
def list_applications(job_id: int | None = None,
                      user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    where = "a.company_id = :company_id"
    params: dict = {"company_id": user.company_id}
    if job_id is not None:
        where += " AND a.job_id = :job_id"
        params["job_id"] = job_id
    return {"applications": applications_payload(db, where, params)}


@router.patch("/{application_id}/status")
def update_application_status(application_id: int, body: ApplicationStatusUpdate,
                              user: User = Depends(require_recruiter),
                              db: Session = Depends(get_db)):
    application = db.query(Application).filter(
        Application.application_id == application_id,
        Application.company_id == user.company_id).first()
    if application is None:
        raise HTTPException(status_code=404, detail="Application not found")

    stages = job_stages(db, application.job_id)
    max_order = stages[-1].stage_order
    current = next(s for s in stages if s.stage_id == application.current_stage_id)
    now = datetime.now(timezone.utc)

    if body.status == REJECTED:
        if application.status == "closed" and application.final_decision == "rejected":
            raise HTTPException(status_code=400, detail="Application is already rejected")
        application.status = "closed"
        application.final_decision = "rejected"
        application.decided_by = user.user_id
        application.decided_at = now
        db.commit()
    else:
        target = next((s for s in stages
                       if stage_column(s.stage_name, s.stage_order, max_order) == body.status), None)
        if target is None:
            raise HTTPException(status_code=422,
                                detail=f"This job has no '{body.status}' stage")
        reopened = application.status == "closed"
        if not reopened and stage_column(current.stage_name, current.stage_order, max_order) == body.status:
            raise HTTPException(status_code=400, detail="Application is already in this stage")
        if reopened:
            # moving a rejected/decided card back into the pipeline re-opens it
            application.status = "active"
            application.final_decision = None
            application.decision_comment = None
            application.decided_by = None
            application.decided_at = None
        if target.stage_id != current.stage_id:
            application.current_stage_id = target.stage_id
            db.add(ApplicationStageHistory(application_id=application.application_id,
                                           job_id=application.job_id,
                                           from_stage_id=current.stage_id,
                                           to_stage_id=target.stage_id,
                                           moved_by=user.user_id))
        db.commit()

    updated = applications_payload(db, "a.application_id = :id", {"id": application_id})[0]
    return {"message": "Application stage updated", "application": updated,
            "status": updated["stage"]}


@router.get("/{application_id}/cv")
def download_cv(application_id: int,
                user: User = Depends(get_current_user),
                db: Session = Depends(get_db)):
    row = db.execute(text("""
        SELECT a.cv_file_path, c.name FROM applications a
        JOIN candidates c ON c.candidate_id = a.candidate_id
        WHERE a.application_id = :id AND a.company_id = :company_id
    """), {"id": application_id, "company_id": user.company_id}).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Application not found")

    path = cv_path(row["cv_file_path"])
    if not path.is_file():
        raise HTTPException(status_code=404, detail="CV file not found")
    ext = path.suffix.lower()
    return FileResponse(path, media_type=CV_MEDIA_TYPES.get(ext, "application/octet-stream"),
                        filename=f"{row['name'].replace(' ', '_')}_CV{ext}")
