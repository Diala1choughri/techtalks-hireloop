import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend.app.core.limiter import limiter
from backend.app.database import SessionLocal
from backend.app.main import app
from backend.app.models.user import User
from backend.app.security import hash_password

client = TestClient(app)

HR = {"email": "hr@test.com", "password": "Test1234!"}
MANAGER = {"email": "manager@test.com", "password": "Test1234!"}
INTERVIEWER = {"email": "interviewer@test.com", "password": "Test1234!"}
VALID_JOB = {"title": "Backend Engineer", "description": "Build APIs",
             "requirements": "Python", "experience_level": "Mid",
             "location": "Beirut", "employment_type": "Full-time", "status": "open"}


def token(creds):
    r = client.post("/api/auth/login", json=creds)
    assert r.status_code == 200
    return r.json()["access_token"]


def auth(creds):
    return {"Authorization": f"Bearer {token(creds)}"}


@pytest.fixture
def created_job():
    r = client.post("/api/jobs", json=VALID_JOB, headers=auth(HR))
    assert r.status_code == 201
    job_id = r.json()["job"]["job_id"]
    yield job_id
    client.delete(f"/api/jobs/{job_id}", headers=auth(HR))


@pytest.fixture
def other_company_hr():
    db = SessionLocal()
    cid = db.execute(text(
        "INSERT INTO companies (name, industry) VALUES ('Other Co (test)', 'Test') "
        "RETURNING company_id")).first()[0]
    db.add(User(company_id=cid, name="Other HR", email="otherhr@test.com", role="hr",
                password_hash=hash_password("Test1234!")))
    db.commit()
    yield {"email": "otherhr@test.com", "password": "Test1234!"}
    db.query(User).filter(User.company_id == cid).delete()
    db.execute(text("DELETE FROM companies WHERE company_id = :c"), {"c": cid})
    db.commit()
    db.close()


# ---------- RBAC ----------
def test_no_token_is_401():
    assert client.post("/api/jobs", json=VALID_JOB).status_code == 401


def test_interviewer_cannot_create_job():
    assert client.post("/api/jobs", json=VALID_JOB, headers=auth(INTERVIEWER)).status_code == 403


def test_hr_and_manager_can_create_job():
    for creds in (HR, MANAGER):
        r = client.post("/api/jobs", json=VALID_JOB, headers=auth(creds))
        assert r.status_code == 201
        client.delete(f"/api/jobs/{r.json()['job']['job_id']}", headers=auth(HR))


def test_interviewer_cannot_update_or_delete(created_job):
    h = auth(INTERVIEWER)
    assert client.put(f"/api/jobs/{created_job}", json=VALID_JOB, headers=h).status_code == 403
    assert client.delete(f"/api/jobs/{created_job}", headers=h).status_code == 403


def test_hr_can_update_job(created_job):
    r = client.put(f"/api/jobs/{created_job}", json={**VALID_JOB, "title": "Senior Engineer"},
                   headers=auth(HR))
    assert r.status_code == 200
    assert r.json()["job"]["title"] == "Senior Engineer"


def test_other_company_cannot_touch_job(created_job, other_company_hr):
    h = auth(other_company_hr)
    assert client.put(f"/api/jobs/{created_job}", json=VALID_JOB, headers=h).status_code == 404
    assert client.delete(f"/api/jobs/{created_job}", headers=h).status_code == 404


# ---------- validation ----------
def test_short_title_is_422_with_message():
    r = client.post("/api/jobs", json={**VALID_JOB, "title": "ab"}, headers=auth(HR))
    assert r.status_code == 422
    assert r.json()["message"] == "Invalid input"
    assert r.json()["errors"][0]["field"] == "title"


def test_bad_status_is_422():
    r = client.post("/api/jobs", json={**VALID_JOB, "status": "banana"}, headers=auth(HR))
    assert r.status_code == 422


def test_extra_field_is_rejected():
    r = client.post("/api/jobs", json={**VALID_JOB, "company_id": 999}, headers=auth(HR))
    assert r.status_code == 422


def test_unknown_route_uses_message_format():
    r = client.get("/api/does-not-exist")
    assert r.status_code == 404 and "message" in r.json()


# ---------- rate limit ----------
def test_login_is_rate_limited():
    limiter.enabled = True
    limiter.reset()
    try:
        codes = [client.post("/api/auth/login", json={**HR, "password": "wrong"}).status_code
                 for _ in range(8)]
        assert 429 in codes
    finally:
        limiter.enabled = False
        limiter.reset()


# ---------- CORS ----------
def test_cors_allows_frontend_origin():
    r = client.options("/api/auth/login", headers={
        "Origin": "http://localhost:5173",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type"})
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_cors_blocks_other_origin():
    r = client.options("/api/auth/login", headers={
        "Origin": "http://evil.example",
        "Access-Control-Request-Method": "POST"})
    assert r.headers.get("access-control-allow-origin") is None


def test_security_headers_present():
    r = client.get("/")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"



def test_manager_can_update_and_delete_job(created_job):
    h = auth(MANAGER)
    r = client.put(f"/api/jobs/{created_job}", json={**VALID_JOB, "title": "Manager Edit"}, headers=h)
    assert r.status_code == 200
    assert client.delete(f"/api/jobs/{created_job}", headers=h).status_code == 204


def test_capitalized_status_is_accepted_and_returned_capitalized():
    r = client.post("/api/jobs", json={**VALID_JOB, "status": "Open"}, headers=auth(HR))
    assert r.status_code == 201
    assert r.json()["job"]["status"] == "Open"
    client.delete(f"/api/jobs/{r.json()['job']['job_id']}", headers=auth(HR))


def test_created_job_has_four_stages(created_job):
    db = SessionLocal()
    try:
        rows = db.execute(
            text("SELECT stage_name FROM job_stages WHERE job_id = :j ORDER BY stage_order"),
            {"j": created_job},
        )
        names = [r[0] for r in rows]
    finally:
        db.close()
    assert names == ["Applied", "Screening", "Interview", "Offer"]