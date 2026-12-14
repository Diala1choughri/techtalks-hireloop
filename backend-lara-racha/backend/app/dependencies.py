from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.models.user import User
from backend.app.tokens import decode_token

bearer = HTTPBearer(auto_error=False)

ROLE_HR = "hr"
ROLE_MANAGER = "manager"
ROLE_INTERVIEWER = "interviewer"
UNAUTHORIZED_HEADERS = {"WWW-Authenticate": "Bearer"}

def get_current_user(creds: HTTPAuthorizationCredentials = Depends(bearer),
                     db: Session = Depends(get_db)) -> User:
    if creds is None:
        raise HTTPException(status_code=401, detail="Missing token",
                            headers=UNAUTHORIZED_HEADERS)
    try:
        payload = decode_token(creds.credentials, "access")
    except ValueError:
        raise HTTPException(status_code=401, detail="Invalid or expired token",
                            headers=UNAUTHORIZED_HEADERS)
    user = db.get(User, int(payload["sub"]))
    if user is None:
        raise HTTPException(status_code=401, detail="User no longer exists",
                            headers=UNAUTHORIZED_HEADERS)
    return user


def require_roles(*allowed_roles: str):
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed_roles:
            raise HTTPException(status_code=403, detail="You do not have permission")
        return user
    return checker




# Roles allowed to manage jobs and move candidates through the pipeline
RECRUITER_ROLES = (ROLE_HR, ROLE_MANAGER)
require_recruiter = require_roles(*RECRUITER_ROLES)