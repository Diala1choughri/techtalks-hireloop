"""Demo-day flow through the API, against the real database (needs seed_dev.py users):

Public job browse -> Apply with CV -> Candidate status lookup -> Recruiter login ->
Create/Edit job -> Move Kanban stage -> Download CV.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend.app.database import SessionLocal
from backend.app.main import app
from backend.app.routers.applications import cv_path

client = TestClient(app)

PDF = b"%PDF-1.4\n% demo flow test CV\n%%EOF\n"
CANDIDATE_EMAIL = "demo.flow.candidate@example.com"


def login(email: str) -> dict:
    res = client.post("/api/auth/login", json={"email": email, "password": "Test1234!"})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def apply(job_id: int, email: str = CANDIDATE_EMAIL, filename="cv.pdf", content=PDF):
    return client.post(
        "/api/applications",
        data={"job_id": job_id, "name": "Demo Flow Candidate", "email": email,
              "phone": "+961 70123456", "consent_given": "true"},
        files={"cv_file": (filename, content, "application/pdf")},
    )


@pytest.fixture()
def hr():
    return login("hr@test.com")


@pytest.fixture()
def created_jobs():
    """Job ids created by a test; their applications, candidates and CV files are removed after."""
    ids: list[int] = []
    yield ids
    db = SessionLocal()
    try:
        for job_id in ids:
            rows = db.execute(text("SELECT candidate_id, cv_file_path FROM applications WHERE job_id = :j"),
                              {"j": job_id}).all()
            for _, stored in rows:
                cv_path(stored).unlink(missing_ok=True)
            db.execute(text("DELETE FROM applications WHERE job_id = :j"), {"j": job_id})
            for candidate_id, _ in rows:
                db.execute(text("DELETE FROM candidates WHERE candidate_id = :c AND NOT EXISTS "
                                "(SELECT 1 FROM applications WHERE candidate_id = :c)"), {"c": candidate_id})
            db.execute(text("DELETE FROM jobs WHERE job_id = :j"), {"j": job_id})
        db.commit()
    finally:
        db.close()


def create_job(hr, created_jobs, **fields) -> int:
    res = client.post("/api/jobs", json={"title": "Demo Flow Engineer", "status": "Open", **fields},
                      headers=hr)
    assert res.status_code == 201, res.text
    job_id = res.json()["job"]["job_id"]
    created_jobs.append(job_id)
    return job_id


def test_full_demo_flow(hr, created_jobs):
    # Recruiter creates, then edits, a job
    job_id = create_job(hr, created_jobs, location="Beirut")
    res = client.put(f"/api/jobs/{job_id}", headers=hr,
                     json={"title": "Demo Flow Engineer II", "status": "Open", "location": "Remote"})
    assert res.status_code == 200
    assert res.json()["job"]["title"] == "Demo Flow Engineer II"
    assert job_id in [j["job_id"] for j in client.get("/api/jobs", headers=hr).json()["jobs"]]

    # Public job board lists it (no login)
    board = client.get("/api/jobs/public")
    assert board.status_code == 200
    listed = [j for j in board.json()["jobs"] if j["job_id"] == job_id]
    assert listed and listed[0]["company_name"] == "Demo Company" and listed[0]["status"] == "Open"

    # Candidate applies with a CV
    res = apply(job_id)
    assert res.status_code == 201, res.text
    application_id = res.json()["application_id"]
    assert res.json()["current_stage"] == "Applied"

    # Status lookup shows the application in Applied
    lookup = client.post("/api/candidates/lookup", json={"job_id": job_id, "email": CANDIDATE_EMAIL})
    assert lookup.status_code == 200
    assert lookup.json()["exists"] is True
    assert [(a["id"], a["stage"]) for a in lookup.json()["applications"]] == [(application_id, "Applied")]
    assert "cv_url" not in lookup.json()["applications"][0]   # candidates never get CV links

    # Recruiter sees it on the board
    board = client.get(f"/api/applications?job_id={job_id}", headers=hr).json()["applications"]
    assert [(a["id"], a["stage"], a["name"]) for a in board] == [(application_id, "Applied", "Demo Flow Candidate")]

    # Kanban moves, including reject and re-open, each written to history
    for stage in ["Screening", "Interview", "Offer", "Rejected", "Interview"]:
        res = client.patch(f"/api/applications/{application_id}/status", json={"status": stage}, headers=hr)
        assert res.status_code == 200, res.text
        assert res.json()["application"]["stage"] == stage
    history = res.json()["application"]["history"]
    assert [h["stage"] for h in history] == ["Applied", "Screening", "Interview", "Offer", "Interview"]

    lookup = client.post("/api/candidates/lookup", json={"job_id": job_id, "email": CANDIDATE_EMAIL})
    assert lookup.json()["applications"][0]["stage"] == "Interview"

    # CV download returns the uploaded file
    res = client.get(f"/api/applications/{application_id}/cv", headers=hr)
    assert res.status_code == 200
    assert res.headers["content-type"] == "application/pdf"
    assert res.content == PDF


def test_apply_rejections(hr, created_jobs):
    job_id = create_job(hr, created_jobs)
    assert apply(job_id, filename="cv.txt").status_code == 400                      # wrong type
    assert apply(job_id, content=b"not a pdf").status_code == 400                   # fake PDF
    assert apply(job_id, content=b"%PDF-" + b"0" * (5 * 1024 * 1024)).status_code == 413  # too big
    assert apply(job_id).status_code == 201
    assert apply(job_id).status_code == 409                                         # duplicate
    assert apply(99999999).status_code == 404                                       # unknown job

    draft_id = create_job(hr, created_jobs, status="Draft")
    assert apply(draft_id).status_code == 400                                       # not open
    assert draft_id not in [j["job_id"] for j in client.get("/api/jobs/public").json()["jobs"]]


def test_pipeline_permissions(hr, created_jobs):
    job_id = create_job(hr, created_jobs)
    application_id = apply(job_id).json()["application_id"]
    interviewer = login("interviewer@test.com")
    other_company = login("nadine.khoury@cedartech.example")   # seed.sql HR, Cedar Tech

    move = {"status": "Screening"}
    assert client.patch(f"/api/applications/{application_id}/status", json=move).status_code == 401
    assert client.patch(f"/api/applications/{application_id}/status", json=move,
                        headers=interviewer).status_code == 403
    assert client.patch(f"/api/applications/{application_id}/status", json=move,
                        headers=other_company).status_code == 404
    assert client.patch(f"/api/applications/{application_id}/status", json={"status": "Hired"},
                        headers=hr).status_code == 422

    assert client.get(f"/api/applications/{application_id}/cv").status_code == 401
    assert client.get(f"/api/applications/{application_id}/cv", headers=other_company).status_code == 404
    assert client.get(f"/api/applications/{application_id}/cv", headers=interviewer).status_code == 200

    assert application_id not in [a["id"] for a in
                                  client.get("/api/applications", headers=other_company).json()["applications"]]


def test_seed_sql_staff_can_log_in_and_see_seeded_pipeline():
    headers = login("nadine.khoury@cedartech.example")
    apps = client.get("/api/applications", headers=headers).json()["applications"]
    assert apps and {a["company"] for a in apps} == {"Cedar Tech"}
    assert {a["stage"] for a in apps} <= {"Applied", "Screening", "Interview", "Offer", "Rejected"}


def test_placeholder_password_hash_is_401_not_500():
    db = SessionLocal()
    try:
        db.execute(text("UPDATE users SET password_hash = 'not-a-real-hash' WHERE email = 'dina.harb@hopebridge.example'"))
        db.commit()
        res = client.post("/api/auth/login", json={"email": "dina.harb@hopebridge.example", "password": "x"})
        assert res.status_code == 401
    finally:
        from backend.app.security import hash_password
        db.execute(text("UPDATE users SET password_hash = :h WHERE email = 'dina.harb@hopebridge.example'"),
                   {"h": hash_password("Test1234!")})
        db.commit()
        db.close()
