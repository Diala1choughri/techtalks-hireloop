from fastapi import APIRouter
from backend.app.schemas.application import ApplicationCreate

router = APIRouter(prefix="/api/applications", tags=["Applications"])

@router.post("/")
def submit_application(body: ApplicationCreate):
    """
    Stub for submitting a job application.
    TODO(SCRUM-20): Save the application to the database.
    """
    return {
        "message": "Submit application stub. Not implemented yet.",
        "job_id": body.job_id,
        "status": "pending"
    }, 501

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