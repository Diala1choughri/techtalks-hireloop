from sqlalchemy import Boolean, Column, DateTime, Integer, String, Text, func

from backend.app.database import Base


# Integrity rules (same company, stage belongs to job, one application per
# candidate per job, decision consistency) are enforced by schema.sql.
class Application(Base):
    __tablename__ = "applications"

    application_id = Column(Integer, primary_key=True, autoincrement=True)
    company_id = Column(Integer, nullable=False)
    candidate_id = Column(Integer, nullable=False)
    job_id = Column(Integer, nullable=False)
    current_stage_id = Column(Integer, nullable=False)
    cv_file_path = Column(String(500), nullable=False)
    consent_given = Column(Boolean, nullable=False)
    consent_at = Column(DateTime(timezone=True), nullable=False)
    applied_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    status = Column(String(20), nullable=False, server_default="active")
    final_decision = Column(String(20), nullable=True)
    decision_comment = Column(Text, nullable=True)
    decided_by = Column(Integer, nullable=True)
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
