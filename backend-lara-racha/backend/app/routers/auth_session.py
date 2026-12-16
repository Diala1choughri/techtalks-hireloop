from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.dependencies import get_current_user
from backend.app.models.user import User
from backend.app.tokens import create_tokens, decode_token
from fastapi import Request
from backend.app.core.limiter import limiter, REFRESH_LIMIT

from backend.app.dependencies import get_current_user, require_roles, ROLE_HR

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from backend.app.core.limiter import limiter
from backend.app.schemas.auth import RegisterCompanyRequest
from backend.app.security import hash_password

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


class RefreshBody(BaseModel):
    refresh_token: str


def user_to_dict(user: User) -> dict:
    return {
        "user_id": user.user_id,
        "company_id": user.company_id,
        "name": user.name,
        "email": user.email,
        "role": user.role.upper()
    }


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return {"user": user_to_dict(user)}


@router.post("/refresh")
@limiter.limit(REFRESH_LIMIT)
def refresh(request: Request, body: RefreshBody, db: Session = Depends(get_db)):
    try:
        payload = decode_token(body.refresh_token, "refresh")
    except ValueError:
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token")
    user = db.get(User, int(payload["sub"]))
    if user is None:
        raise HTTPException(status_code=401, detail="User no longer exists")
    return create_tokens(user.user_id)


@router.post("/logout")
def logout():
    return {"message": "Logged out"}

@router.get("/hr-only")
def hr_only(user: User = Depends(require_roles(ROLE_HR))):
    """Sample endpoint protected by role. Replace with real endpoints later."""
    return {"ok": True, "role": user.role.upper()}



@router.post("/register", status_code=201)
@limiter.limit("3/minute")
def register_company(request: Request, body: RegisterCompanyRequest,
                     db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    if db.query(User.user_id).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    # TEMPORARY fallback until the form has a company field
    company_name = body.company_name or f"{body.name}'s Company"
    try:
        company_id = db.execute(
            text("INSERT INTO companies (name, industry) VALUES (:n, :i) RETURNING company_id"),
            {"n": company_name, "i": body.industry},
        ).scalar_one()
        user = User(company_id=company_id, name=body.name, email=email, role="hr",
                    password_hash=hash_password(body.password))
        db.add(user)
        db.commit()                      # company and first HR user are saved together or not at all
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    db.refresh(user)
    return {**create_tokens(user.user_id), "user": user_to_dict(user)}