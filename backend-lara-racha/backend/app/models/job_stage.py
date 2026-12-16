from sqlalchemy import (
    Column,
    Integer,
    String,
    ForeignKey,
    UniqueConstraint
)

from backend.app.database import Base


class JobStage(Base):
    __tablename__ = "job_stages"

    __table_args__ = (
        UniqueConstraint(
            "job_id",
            "stage_order",
            name="job_stages_job_id_stage_order_key"
        ),
        UniqueConstraint(
            "job_id",
            "stage_id",
            name="job_stages_job_id_stage_id_key"
        ),
    )

    stage_id = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    job_id = Column(
        Integer,
        ForeignKey("jobs.job_id", ondelete="CASCADE"),
        nullable=False
    )

    stage_name = Column(String(80), nullable=False)
    stage_order = Column(Integer, nullable=False)