from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from backend.app.database import SessionLocal
from backend.app.main import app
from backend.app.models.candidate import Candidate
from backend.app.models.job import Job
from backend.app.models.job_stage import JobStage
from backend.app.models.user import User
from backend.app.security import hash_password

client = TestClient(app)

# Seeded users from seed_dev.py
HR_CREDS = {"email": "hr@test.com", "password": "Test1234!"}
INTERVIEWER_CREDS = {"email": "interviewer@test.com", "password": "Test1234!"}


def login(creds: dict) -> dict:
    res = client.post("/api/auth/login", json=creds)
    assert res.status_code == 200, f"Login failed: {res.text}"
    return res.json()


def auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def db_session():
    """Provides a SQLAlchemy session and cleans up test-created records afterward."""
    db = SessionLocal()
    created_job_ids: list[int] = []
    created_candidate_ids: list[int] = []
    created_company_ids: list[int] = []

    yield {
        "db": db,
        "job_ids": created_job_ids,
        "candidate_ids": created_candidate_ids,
        "company_ids": created_company_ids,
    }

    try:
        for job_id in created_job_ids:
            db.execute(
                text("DELETE FROM application_stage_history WHERE job_id = :job_id"),
                {"job_id": job_id},
            )
            db.execute(
                text("DELETE FROM applications WHERE job_id = :job_id"),
                {"job_id": job_id},
            )
            db.execute(
                text("DELETE FROM job_stages WHERE job_id = :job_id"),
                {"job_id": job_id},
            )
            db.execute(
                text("DELETE FROM jobs WHERE job_id = :job_id"),
                {"job_id": job_id},
            )

        for cand_id in created_candidate_ids:
            db.execute(
                text("DELETE FROM candidates WHERE candidate_id = :cand_id"),
                {"cand_id": cand_id},
            )

        for comp_id in created_company_ids:
            db.execute(
                text("DELETE FROM users WHERE company_id = :comp_id"),
                {"comp_id": comp_id},
            )
            db.execute(
                text("DELETE FROM companies WHERE company_id = :comp_id"),
                {"comp_id": comp_id},
            )

        db.commit()
    finally:
        db.close()


# ---------------------------------------------------------------------------
# 1. End-to-End Recruitment Flow:
#    Job Creation -> Candidate Lookup & Application -> Stage Transitions -> Status Lookup
# ---------------------------------------------------------------------------
def test_end_to_end_recruitment_pipeline_flow(db_session):
    db = db_session["db"]
    hr_session = login(HR_CREDS)
    hr_token = hr_session["access_token"]
    hr_user_id = hr_session["user"]["user_id"]
    company_id = hr_session["user"]["company_id"]

    # Step 1: Recruiter creates a new open job via API
    job_payload = {
        "title": "Senior Backend Engineer (SCRUM-38)",
        "description": "Build and scale FastAPI services.",
        "requirements": "Python, PostgreSQL, SQLAlchemy",
        "experience_level": "Senior",
        "location": "Beirut / Hybrid",
        "employment_type": "Full-time",
        "status": "Open",
    }
    create_res = client.post("/api/jobs", json=job_payload, headers=auth_headers(hr_token))
    assert create_res.status_code == 201
    created_job = create_res.json()["job"]
    job_id = created_job["job_id"]
    db_session["job_ids"].append(job_id)

    assert created_job["title"] == job_payload["title"]
    assert created_job["status"] == "Open"
    assert created_job["company_id"] == company_id

    # Verify default stages were created in order: Applied -> Screening -> Interview -> Offer
    stages = (
        db.query(JobStage)
        .filter(JobStage.job_id == job_id)
        .order_by(JobStage.stage_order.asc())
        .all()
    )
    assert [s.stage_name for s in stages] == ["Applied", "Screening", "Interview", "Offer"]
    stage_by_name = {s.stage_name: s.stage_id for s in stages}

    # Step 2: Candidate lookup before applying returns exists=False
    candidate_email = "scrum38.candidate@example.com"
    lookup_before = client.post(
        "/api/candidates/lookup",
        json={"job_id": job_id, "email": candidate_email},
    )
    assert lookup_before.status_code == 200
    assert lookup_before.json() == {"exists": False, "applications": []}

    # Step 3: Candidate applies (stored in candidates + applications at 'Applied' stage)
    candidate = Candidate(
        company_id=company_id,
        name="Maya Haddad",
        email=candidate_email,
        phone="+96170123456",
    )
    db.add(candidate)
    db.flush()
    db_session["candidate_ids"].append(candidate.candidate_id)

    app_id = db.execute(
        text(
            """
            INSERT INTO applications (
                company_id, candidate_id, job_id, current_stage_id,
                cv_file_path, consent_given, consent_at, status
            )
            VALUES (
                :company_id, :candidate_id, :job_id, :stage_id,
                'cvs/maya_haddad.pdf', TRUE, :consent_at, 'active'
            )
            RETURNING application_id
            """
        ),
        {
            "company_id": company_id,
            "candidate_id": candidate.candidate_id,
            "job_id": job_id,
            "stage_id": stage_by_name["Applied"],
            "consent_at": datetime.now(timezone.utc),
        },
    ).scalar_one()
    db.commit()

    # Candidate lookup after applying returns exists=True
    lookup_after = client.post(
        "/api/candidates/lookup",
        json={"job_id": job_id, "email": candidate_email},
    )
    assert lookup_after.status_code == 200
    assert lookup_after.json()["exists"] is True
    assert [a["job_id"] for a in lookup_after.json()["applications"]] == [job_id]

    # Step 4: Stage transitions (Applied -> Screening -> Interview) with audit history
    transitions = [
        ("Applied", "Screening"),
        ("Screening", "Interview"),
    ]
    for from_name, to_name in transitions:
        from_id = stage_by_name[from_name]
        to_id = stage_by_name[to_name]

        db.execute(
            text(
                """
                UPDATE applications
                SET current_stage_id = :to_stage
                WHERE application_id = :app_id
                """
            ),
            {"to_stage": to_id, "app_id": app_id},
        )
        db.execute(
            text(
                """
                INSERT INTO application_stage_history (
                    application_id, job_id, from_stage_id, to_stage_id, moved_by
                )
                VALUES (:app_id, :job_id, :from_stage, :to_stage, :moved_by)
                """
            ),
            {
                "app_id": app_id,
                "job_id": job_id,
                "from_stage": from_id,
                "to_stage": to_id,
                "moved_by": hr_user_id,
            },
        )
    db.commit()

    # Step 5: Status lookup verifies current stage is 'Interview' and history has 2 transitions
    current_row = db.execute(
        text(
            """
            SELECT a.status, js.stage_name
            FROM applications a
            JOIN job_stages js ON js.stage_id = a.current_stage_id
            WHERE a.application_id = :app_id
            """
        ),
        {"app_id": app_id},
    ).mappings().one()
    assert current_row["status"] == "active"
    assert current_row["stage_name"] == "Interview"

    history_count = db.execute(
        text("SELECT COUNT(*) FROM application_stage_history WHERE application_id = :app_id"),
        {"app_id": app_id},
    ).scalar_one()
    assert history_count == 2

    # Step 6: Deleting a job with active applications is blocked (409), closing it succeeds (200)
    delete_conflict = client.delete(f"/api/jobs/{job_id}", headers=auth_headers(hr_token))
    assert delete_conflict.status_code == 409

    close_res = client.put(
        f"/api/jobs/{job_id}",
        json={**job_payload, "status": "Closed"},
        headers=auth_headers(hr_token),
    )
    assert close_res.status_code == 200
    assert close_res.json()["job"]["status"] == "Closed"


# ---------------------------------------------------------------------------
# 2. Negative Tests: Authorization & Role Enforcement
# ---------------------------------------------------------------------------
def test_unauthorized_and_non_recruiter_access_rejected(db_session):
    hr_token = login(HR_CREDS)["access_token"]
    interviewer_token = login(INTERVIEWER_CREDS)["access_token"]

    valid_job = {"title": "QA Automation Engineer", "status": "Draft"}

    # Unauthenticated candidate/guest cannot create a job (401)
    assert client.post("/api/jobs", json=valid_job).status_code == 401

    # Non-recruiter (interviewer) cannot create a job (403)
    assert (
        client.post("/api/jobs", json=valid_job, headers=auth_headers(interviewer_token)).status_code
        == 403
    )

    # Create a job as HR so we can test update/delete RBAC
    create_res = client.post("/api/jobs", json=valid_job, headers=auth_headers(hr_token))
    assert create_res.status_code == 201
    job_id = create_res.json()["job"]["job_id"]
    db_session["job_ids"].append(job_id)

    # Unauthenticated and interviewer users cannot update or delete the job
    assert client.put(f"/api/jobs/{job_id}", json=valid_job).status_code == 401
    assert (
        client.put(
            f"/api/jobs/{job_id}", json=valid_job, headers=auth_headers(interviewer_token)
        ).status_code
        == 403
    )
    assert client.delete(f"/api/jobs/{job_id}").status_code == 401
    assert (
        client.delete(f"/api/jobs/{job_id}", headers=auth_headers(interviewer_token)).status_code
        == 403
    )


def test_cross_company_recruiter_cannot_modify_other_company_job(db_session):
    db = db_session["db"]
    hr_token = login(HR_CREDS)["access_token"]

    # HR in Company A creates a job
    job_payload = {"title": "Data Engineer", "status": "Open"}
    res = client.post("/api/jobs", json=job_payload, headers=auth_headers(hr_token))
    assert res.status_code == 201
    job_id = res.json()["job"]["job_id"]
    db_session["job_ids"].append(job_id)

    # Create a second company + HR user in Company B
    other_company_id = db.execute(
        text("INSERT INTO companies (name, industry) VALUES ('OtherCorp', 'Tech') RETURNING company_id")
    ).scalar_one()
    db_session["company_ids"].append(other_company_id)

    other_hr = User(
        company_id=other_company_id,
        name="Other HR",
        email="other.hr.scrum38@example.com",
        password_hash=hash_password("Test1234!"),
        role="hr",
    )
    db.add(other_hr)
    db.commit()

    other_token = login({"email": "other.hr.scrum38@example.com", "password": "Test1234!"})["access_token"]

    # Company B HR gets 404 when attempting to update or delete Company A's job
    assert (
        client.put(
            f"/api/jobs/{job_id}",
            json={**job_payload, "status": "Closed"},
            headers=auth_headers(other_token),
        ).status_code
        == 404
    )
    assert client.delete(f"/api/jobs/{job_id}", headers=auth_headers(other_token)).status_code == 404


# ---------------------------------------------------------------------------
# 3. Negative Tests: Invalid Payloads, Lookups & Invalid Stage Transitions
# ---------------------------------------------------------------------------
def test_invalid_job_payload_and_candidate_lookup_validation():
    hr_token = login(HR_CREDS)["access_token"]

    # Title too short (< 3 chars) -> 422
    assert (
        client.post(
            "/api/jobs",
            json={"title": "AI", "status": "Open"},
            headers=auth_headers(hr_token),
        ).status_code
        == 422
    )

    # Unsupported job status -> 422
    assert (
        client.post(
            "/api/jobs",
            json={"title": "Valid Title", "status": "archived"},
            headers=auth_headers(hr_token),
        ).status_code
        == 422
    )

    # Lookup on a non-existent job_id -> 404
    assert (
        client.post(
            "/api/candidates/lookup",
            json={"job_id": 99999999, "email": "nobody@example.com"},
        ).status_code
        == 404
    )


def test_invalid_stage_transition_and_duplicate_application_rejected(db_session):
    db = db_session["db"]
    hr_session = login(HR_CREDS)
    hr_token = hr_session["access_token"]
    company_id = hr_session["user"]["company_id"]

    res = client.post(
        "/api/jobs",
        json={"title": "Platform Engineer", "status": "Open"},
        headers=auth_headers(hr_token),
    )
    assert res.status_code == 201
    job_id = res.json()["job"]["job_id"]
    db_session["job_ids"].append(job_id)

    applied_stage = (
        db.query(JobStage)
        .filter(JobStage.job_id == job_id, JobStage.stage_name == "Applied")
        .one()
    )

    candidate = Candidate(
        company_id=company_id,
        name="Karim Nassar",
        email="karim.nassar@example.com",
    )
    db.add(candidate)
    db.flush()
    db_session["candidate_ids"].append(candidate.candidate_id)

    insert_app_sql = text(
        """
        INSERT INTO applications (
            company_id, candidate_id, job_id, current_stage_id,
            cv_file_path, consent_given, consent_at, status
        )
        VALUES (
            :company_id, :candidate_id, :job_id, :stage_id,
            'cvs/karim.pdf', TRUE, :consent_at, 'active'
        )
        RETURNING application_id
        """
    )
    params = {
        "company_id": company_id,
        "candidate_id": candidate.candidate_id,
        "job_id": job_id,
        "stage_id": applied_stage.stage_id,
        "consent_at": datetime.now(timezone.utc),
    }
    app_id = db.execute(insert_app_sql, params).scalar_one()
    db.commit()

    # Duplicate application for the same (candidate_id, job_id) must fail
    with pytest.raises(IntegrityError):
        db.execute(insert_app_sql, params)
        db.commit()
    db.rollback()

    # Transitioning to a non-existent stage_id must fail foreign key integrity
    with pytest.raises(IntegrityError):
        db.execute(
            text(
                """
                UPDATE applications
                SET current_stage_id = 99999999
                WHERE application_id = :app_id
                """
            ),
            {"app_id": app_id},
        )
        db.commit()
    db.rollback()