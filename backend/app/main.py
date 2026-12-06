from fastapi import FastAPI

from backend.app.routers.auth import router as auth_router
from backend.app.routers.candidates import router as candidates_router
from backend.app.routers.applications import router as applications_router
from backend.app.routers.job_applications import (
    router as job_applications_router,
    application_router,
)
app = FastAPI(title="HireLoop API")

app.include_router(auth_router)
app.include_router(candidates_router)
app.include_router(applications_router)
app.include_router(job_applications_router)
app.include_router(application_router)

@app.get("/")
def root():
    return {"message": "HireLoop API is running"}