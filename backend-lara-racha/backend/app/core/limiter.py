import os

from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(
    key_func=get_remote_address,
    enabled=os.getenv("RATE_LIMIT_ENABLED", "true").lower() == "true",
)

LOGIN_LIMIT = os.getenv("LOGIN_RATE_LIMIT", "5/minute")
REFRESH_LIMIT = os.getenv("REFRESH_RATE_LIMIT", "20/minute")
PUBLIC_LIMIT = os.getenv("PUBLIC_RATE_LIMIT", "10/minute")