from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    DateTime,
    UniqueConstraint,
    CheckConstraint,
    func
)

from backend.app.database import Base


class Job(Base):
    __tablename__ = "jobs"

    __table_args__ = (
        UniqueConstraint(
            "company_id",
            "job_id",
            name="jobs_company_id_job_id_key"
        ),
        CheckConstraint(
            "status IN ('draft', 'open', 'closed')",
            name="jobs_status_check"
        ),
    )

    job_id = Column(Integer, primary_key=True, autoincrement=True)
    company_id = Column(Integer, nullable=False)
    created_by = Column(Integer, nullable=False)

    title = Column(String(150), nullable=False)
    description = Column(Text, nullable=True)
    requirements = Column(Text, nullable=True)
    experience_level = Column(String(50), nullable=True)
    location = Column(String(120), nullable=True)
    employment_type = Column(String(50), nullable=True)

    status = Column(
        String(20),
        nullable=False,
        server_default="draft"
    )

    created_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now()
    )