

from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    Boolean,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    UniqueConstraint,
    CheckConstraint,
    func
)


from backend.app.database import Base


class Application(Base):
    __tablename__ = "applications"

    __table_args__ = (
        UniqueConstraint(
            "candidate_id",
            "job_id",
            name="applications_candidate_id_job_id_key"
        ),
        UniqueConstraint(
            "application_id",
            "job_id",
            name="applications_application_id_job_id_key"
        ),
        ForeignKeyConstraint(
            ["company_id", "candidate_id"],
            ["candidates.company_id", "candidates.candidate_id"]
        ),
        ForeignKeyConstraint(
            ["company_id", "job_id"],
            ["jobs.company_id", "jobs.job_id"]
        ),
        ForeignKeyConstraint(
            ["job_id", "current_stage_id"],
            ["job_stages.job_id", "job_stages.stage_id"]
        ),
        CheckConstraint(
            "consent_given = TRUE",
            name="applications_consent_given_check"
        ),
        CheckConstraint(
            "status IN ('active', 'closed')",
            name="applications_status_check"
        ),
        CheckConstraint(
            "final_decision IS NULL OR final_decision IN ('hired', 'rejected')",
            name="applications_final_decision_check"
        ),
        CheckConstraint(
              """
              (status = 'active'
              AND final_decision IS NULL
              AND decided_by IS NULL
              AND decided_at IS NULL)
              OR
              (status = 'closed'
              AND final_decision IS NOT NULL
              AND decided_by IS NOT NULL
              AND decided_at IS NOT NULL)
              """,
              name="applications_status_decision_consistency_check"
        ),
)

    application_id = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )



    company_id = Column(Integer, nullable=False)
    candidate_id = Column(Integer, nullable=False)
    job_id = Column(Integer, nullable=False)
    current_stage_id = Column(Integer, nullable=False)

    cv_file_path = Column(String(500), nullable=False)
    consent_given = Column(Boolean, nullable=False)
    consent_at = Column(DateTime(timezone=True), nullable=False)

    applied_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now()
    )

    status = Column(
        String(20),
        nullable=False,
        server_default="active"
    )

    final_decision = Column(String(20), nullable=True)
    decision_comment = Column(Text, nullable=True)

    decided_by = Column(
        Integer,
        ForeignKey("users.user_id"),
        nullable=True
    )

    decided_at = Column(DateTime(timezone=True), nullable=True)


class ApplicationStageHistory(Base):
    __tablename__ = "application_stage_history"

    history_id = Column(Integer, primary_key=True, autoincrement=True)
    application_id = Column(Integer, nullable=False)
    job_id = Column(Integer, nullable=False)
    from_stage_id = Column(Integer, nullable=True)
    to_stage_id = Column(Integer, nullable=False)
    moved_by = Column(Integer, nullable=True)
    moved_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
