
import os
from datetime import datetime, timezone
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg2://hireloop_user:your_local_password@localhost:5432/hireloop",
)

engine = create_engine(DATABASE_URL)


@pytest.fixture()
def conn():
    connection = engine.connect()
    trans = connection.begin()
    try:
        yield connection
    finally:
        trans.rollback()
        connection.close()


def _seed_company_job_and_candidate(conn):
    company_id = conn.execute(
        text("INSERT INTO companies (name, industry) VALUES ('Acme Tech', 'Software') RETURNING company_id")
    ).scalar_one()

    user_id = conn.execute(
        text(
            """
            INSERT INTO users (company_id, name, email, password_hash, role)
            VALUES (:company_id, 'Recruiter User', 'recruiter@acme.test', 'hashed_pw', 'hr')
            RETURNING user_id
            """
        ),
        {"company_id": company_id},
    ).scalar_one()

    job_id = conn.execute(
        text(
            """
            INSERT INTO jobs (company_id, created_by, title, status)
            VALUES (:company_id, :user_id, 'Backend Developer', 'open')
            RETURNING job_id
            """
        ),
        {"company_id": company_id, "user_id": user_id},
    ).scalar_one()

    stage_1_id = conn.execute(
        text(
            """
            INSERT INTO job_stages (job_id, stage_name, stage_order)
            VALUES (:job_id, 'Applied', 1)
            RETURNING stage_id
            """
        ),
        {"job_id": job_id},
    ).scalar_one()

    stage_2_id = conn.execute(
        text(
            """
            INSERT INTO job_stages (job_id, stage_name, stage_order)
            VALUES (:job_id, 'Interview', 2)
            RETURNING stage_id
            """
        ),
        {"job_id": job_id},
    ).scalar_one()

    candidate_id = conn.execute(
        text(
            """
            INSERT INTO candidates (company_id, name, email)
            VALUES (:company_id, 'Candidate One', 'cand1@example.test')
            RETURNING candidate_id
            """
        ),
        {"company_id": company_id},
    ).scalar_one()

    return {
        "company_id": company_id,
        "user_id": user_id,
        "job_id": job_id,
        "stage_1_id": stage_1_id,
        "stage_2_id": stage_2_id,
        "candidate_id": candidate_id,
    }


def test_duplicate_application_rejected_by_unique_constraint(conn):
    data = _seed_company_job_and_candidate(conn)
    now = datetime.now(timezone.utc)

    insert_sql = text(
        """
        INSERT INTO applications (
            company_id, candidate_id, job_id, current_stage_id,
            cv_file_path, consent_given, consent_at, status
        )
        VALUES (
            :company_id, :candidate_id, :job_id, :stage_id,
            'cvs/cand1.pdf', TRUE, :consent_at, 'active'
        )
        """
    )
    params = {
        "company_id": data["company_id"],
        "candidate_id": data["candidate_id"],
        "job_id": data["job_id"],
        "stage_id": data["stage_1_id"],
        "consent_at": now,
    }

    conn.execute(insert_sql, params)

    with pytest.raises(IntegrityError):
        conn.execute(insert_sql, params)


def test_candidate_apply_and_recruiter_pipeline_flow(conn):
    data = _seed_company_job_and_candidate(conn)
    now = datetime.now(timezone.utc)

    app_id = conn.execute(
        text(
            """
            INSERT INTO applications (
                company_id, candidate_id, job_id, current_stage_id,
                cv_file_path, consent_given, consent_at, status
            )
            VALUES (
                :company_id, :candidate_id, :job_id, :stage_1_id,
                'cvs/cand2.pdf', TRUE, :consent_at, 'active'
            )
            RETURNING application_id
            """
        ),
        {
            "company_id": data["company_id"],
            "candidate_id": data["candidate_id"],
            "job_id": data["job_id"],
            "stage_1_id": data["stage_1_id"],
            "consent_at": now,
        },
    ).scalar_one()

    conn.execute(
        text(
            """
            UPDATE applications
            SET current_stage_id = :stage_2_id
            WHERE application_id = :app_id
            """
        ),
        {"stage_2_id": data["stage_2_id"], "app_id": app_id},
    )
    conn.execute(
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
            "job_id": data["job_id"],
            "from_stage": data["stage_1_id"],
            "to_stage": data["stage_2_id"],
            "moved_by": data["user_id"],
        },
    )

    current_stage = conn.execute(
        text("SELECT current_stage_id FROM applications WHERE application_id = :app_id"),
        {"app_id": app_id},
    ).scalar_one()
    assert current_stage == data["stage_2_id"]


def test_deleting_application_cascades_to_stage_history(conn):
    data = _seed_company_job_and_candidate(conn)
    now = datetime.now(timezone.utc)

    app_id = conn.execute(
        text(
            """
            INSERT INTO applications (
                company_id, candidate_id, job_id, current_stage_id,
                cv_file_path, consent_given, consent_at, status
            )
            VALUES (
                :company_id, :candidate_id, :job_id, :stage_1_id,
                'cvs/cand3.pdf', TRUE, :consent_at, 'active'
            )
            RETURNING application_id
            """
        ),
        {
            "company_id": data["company_id"],
            "candidate_id": data["candidate_id"],
            "job_id": data["job_id"],
            "stage_1_id": data["stage_1_id"],
            "consent_at": now,
        },
    ).scalar_one()

    conn.execute(
        text(
            """
            INSERT INTO application_stage_history (
                application_id, job_id, from_stage_id, to_stage_id, moved_by
            )
            VALUES (:app_id, :job_id, NULL, :stage_1_id, :moved_by)
            """
        ),
        {
            "app_id": app_id,
            "job_id": data["job_id"],
            "stage_1_id": data["stage_1_id"],
            "moved_by": data["user_id"],
        },
    )

    conn.execute(
        text("DELETE FROM applications WHERE application_id = :app_id"),
        {"app_id": app_id},
    )

    history_count = conn.execute(
        text("SELECT COUNT(*) FROM application_stage_history WHERE application_id = :app_id"),
        {"app_id": app_id},
    ).scalar_one()
    assert history_count == 0




