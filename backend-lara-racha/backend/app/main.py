from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[2] / ".env")   # must run first

from fastapi import FastAPI

from backend.app.core.cors import setup_cors
from backend.app.core.errors import register_error_handlers
from backend.app.core.headers import add_security_headers
from backend.app.core.limiter import limiter
from backend.app.routers.applications import router as applications_router
from backend.app.routers.auth import router as auth_router


from fastapi import Request
from fastapi.exceptions import HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.app.routers.auth_session import router as session_router
from backend.app.routers.candidates import router as candidates_router
from backend.app.routers.jobs import router as jobs_router
from backend.app.routers.candidates import router as candidates_router
from backend.app.routers.applications import router as applications_router
from backend.app.routers.job_applications import (
    router as job_applications_router,
    application_router,
)

app = FastAPI(title="HireLoop API")
app.state.limiter = limiter

register_error_handlers(app)
add_security_headers(app)

app.include_router(auth_router)
app.include_router(session_router)
app.include_router(candidates_router)
app.include_router(jobs_router)
app.include_router(applications_router)

app.include_router(job_applications_router)
app.include_router(application_router)



setup_cors(app)   # added last, so it wraps everything else


@app.get("/")
def root():
    return {"message": "HireLoop API is running"}

