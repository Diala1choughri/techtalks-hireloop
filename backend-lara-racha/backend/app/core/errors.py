import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from starlette.exceptions import HTTPException as StarletteHTTPException

from backend.app.core.cors import get_allowed_origins
logger = logging.getLogger("hireloop")


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, exc: StarletteHTTPException):
        # The frontend reads "message", FastAPI's default is "detail".
        # Also covers unknown routes (404) and wrong methods (405).
        return JSONResponse(status_code=exc.status_code,
                            content={"message": exc.detail},
                            headers=getattr(exc, "headers", None))

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError): #This handles requests that fail Pydantic validation.
        # Return field and message only. Never echo the submitted input
        # (it can contain passwords).
        errors = [{"field": ".".join(str(p) for p in e["loc"][1:]), "message": e["msg"]}
                  for e in exc.errors()]
        return JSONResponse(status_code=422,
                            content={"message": "Invalid input", "errors": errors})

    @app.exception_handler(RateLimitExceeded)
    async def rate_limited(request: Request, exc: RateLimitExceeded):
        return JSONResponse(status_code=429,
                            content={"message": "Too many requests. Please try again later."})

    @app.exception_handler(Exception)
    async def unhandled(request: Request, exc: Exception):
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        response = JSONResponse(status_code=500, content={"message": "Internal server error"})
        origin = request.headers.get("origin")
        if origin and origin in get_allowed_origins():
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Vary"] = "Origin"
        return response
