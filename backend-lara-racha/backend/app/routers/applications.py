
from pathlib import Path
from datetime import datetime, timezone
from uuid import uuid4
import zipfile
from io import BytesIO
from pydantic import EmailStr

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from backend.app.database import get_db
from backend.app.models.application import Application
from backend.app.models.candidate import Candidate
from backend.app.models.job import Job
from backend.app.models.job_stage import JobStage
from backend.app.models.application_stage_history import ApplicationStageHistory
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Request
from backend.app.core.limiter import limiter, PUBLIC_LIMIT

router = APIRouter(
    prefix="/api/applications",
    tags=["Applications"]
)


# Private folder for candidate CV files
UPLOAD_DIR = Path(__file__).resolve().parents[3] / "private_uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

# CV upload rules
MAX_CV_SIZE = 5 * 1024 * 1024  # 5 MB
ALLOWED_CV_EXTENSIONS = {".pdf", ".docx"}

def validate_cv_file(filename: str, file_content: bytes):
    extension = Path(filename).suffix.lower()

    # Check the file extension
    if extension not in ALLOWED_CV_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Only PDF and DOCX files are allowed."
        )

    # Check the actual file content
    if extension == ".pdf":
        if not file_content.startswith(b"%PDF-"):
            raise HTTPException(
                status_code=400,
                detail="The uploaded file is not a valid PDF."
            )

    elif extension == ".docx":
        try:
            with zipfile.ZipFile(BytesIO(file_content)) as docx:
                if (
                    "[Content_Types].xml" not in docx.namelist()
                    or "word/document.xml" not in docx.namelist()
                ):
                    raise HTTPException(
                        status_code=400,
                        detail="The uploaded file is not a valid DOCX."
                    )
        except zipfile.BadZipFile:
            raise HTTPException(
                status_code=400,
                detail="The uploaded file is not a valid DOCX."
            )

async def read_and_validate_cv(file: UploadFile) -> bytes:
    # Read only up to 5 MB + 1 byte
    file_content = await file.read(MAX_CV_SIZE + 1)

    # Reject files larger than 5 MB
    if len(file_content) > MAX_CV_SIZE:
        raise HTTPException(
            status_code=413,
            detail="CV file must not exceed 5 MB."
        )

    # Reject empty files
    if not file_content:
        raise HTTPException(
            status_code=400,
            detail="CV file cannot be empty."
        )

    # Validate extension and actual content
    validate_cv_file(file.filename or "", file_content)

    return file_content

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
    db: Session = Depends(get_db)
):
    # 1. Validate the uploaded CV
    file_content = await read_and_validate_cv(cv_file)

    # 2. Validate candidate information
    name = name.strip()
    email = email.strip().lower()

    if len(name) < 2 or len(name) > 120:
        raise HTTPException(
            status_code=400,
            detail="Name must be between 2 and 120 characters."
        )
    
    if phone and len(phone.strip()) > 30:
        raise HTTPException(
            status_code=400,
            detail="Phone number must not exceed 30 characters."
        )

    if not consent_given:
        raise HTTPException(
            status_code=400,
            detail="You must provide consent before applying."
        )

    # 3. Check whether the job exists
    job = db.query(Job).filter(
        Job.job_id == job_id
    ).first()

    if job is None:
        raise HTTPException(
            status_code=404,
            detail="Job not found."
        )

    # 4. Check whether the job is accepting applications
    if job.status != "open":
        raise HTTPException(
            status_code=400,
            detail="This job is not currently accepting applications."
        )   

    # 8. Find the first stage in this job's pipeline
    first_stage = db.query(JobStage).filter(
        JobStage.job_id == job.job_id
    ).order_by(
        JobStage.stage_order.asc()
    ).first()

    if first_stage is None:
        raise HTTPException(
            status_code=409,
            detail="This job does not have an application pipeline configured yet."
        )

    # 5. Find the candidate within this company's records
    candidate = db.query(Candidate).filter(
        Candidate.company_id == job.company_id,
        Candidate.email == email
    ).first()

    # 6. Check for duplicate applications
    if candidate is not None:
        existing_application = db.query(Application).filter(
            Application.candidate_id == candidate.candidate_id,
            Application.job_id == job.job_id
        ).first()

        if existing_application is not None:
            raise HTTPException(
                status_code=409,
                detail="You have already applied for this job."
            )

    # 7. Create a candidate if they don't exist
    if candidate is None:
        candidate = Candidate(
            company_id=job.company_id,
            name=name,
            email=email,
            phone=phone.strip() if phone else None
        )

        db.add(candidate)

        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                status_code=409,
                detail="Could not create the candidate record. Please try again."
            )

    # 9. Generate a unique filename for the CV
    file_extension = Path(cv_file.filename or "").suffix.lower()
    stored_filename = f"{uuid4()}{file_extension}"

    # 10. Save the CV in private storage
    file_path = UPLOAD_DIR / stored_filename

    try:
        with file_path.open("wb") as cv:
            cv.write(file_content)

    except OSError:
        raise HTTPException(
            status_code=500,
            detail="Could not save the uploaded CV."
        )

    # 11. Create the application record
    application = Application(
        company_id=job.company_id,
        candidate_id=candidate.candidate_id,
        job_id=job.job_id,
        current_stage_id=first_stage.stage_id,
        cv_file_path=str(Path("private_uploads") / stored_filename),
        consent_given=True,
        consent_at=datetime.now(timezone.utc)
    )

    try:
        db.add(application)
        db.flush()

        # 12. Record the initial pipeline stage
        stage_history = ApplicationStageHistory(
            application_id=application.application_id,
            job_id=job.job_id,
            from_stage_id=None,
            to_stage_id=first_stage.stage_id,
            moved_by=None
        )

        db.add(stage_history)
        db.commit()

    except IntegrityError:
        db.rollback()
        file_path.unlink(missing_ok=True)

        raise HTTPException(
            status_code=409,
            detail="An application already exists for this job."
        )

    except Exception:
        db.rollback()
        file_path.unlink(missing_ok=True)
        raise

    return {
        "message": "Application submitted successfully.",
        "application_id": application.application_id,
        "current_stage": first_stage.stage_name
    }

@router.get("/")
def get_applications():
    """
    Stub for viewing job applications.
    TODO(SCRUM-20): Fetch applications from the database.
    """
    return {
        "message": "View applications stub. Not implemented yet.",
        "applications": []
    }, 501

