from sqlalchemy import (
    Column,
    Integer,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    func
)

from backend.app.database import Base


class ApplicationStageHistory(Base):
    __tablename__ = "application_stage_history"

    __table_args__ = (
        ForeignKeyConstraint(
            ["application_id", "job_id"],
            ["applications.application_id", "applications.job_id"]
        ),
        ForeignKeyConstraint(
            ["job_id", "from_stage_id"],
            ["job_stages.job_id", "job_stages.stage_id"]
        ),
        ForeignKeyConstraint(
            ["job_id", "to_stage_id"],
            ["job_stages.job_id", "job_stages.stage_id"]
        ),
    )

    history_id = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    application_id = Column(Integer, nullable=False)
    job_id = Column(Integer, nullable=False)

    from_stage_id = Column(Integer, nullable=True)
    to_stage_id = Column(Integer, nullable=False)

    moved_by = Column(
        Integer,
        ForeignKey("users.user_id"),
        nullable=True
    )

    moved_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now()
    )