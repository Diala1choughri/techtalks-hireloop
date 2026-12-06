from sqlalchemy import Column, DateTime, Integer, String, Text, func

from backend.app.database import Base


class Job(Base):
    __tablename__ = "jobs"

    job_id = Column(Integer, primary_key=True, autoincrement=True)
    company_id = Column(Integer, nullable=False)
    created_by = Column(Integer, nullable=False)
    title = Column(String(150), nullable=False)
    description = Column(Text, nullable=True)
    requirements = Column(Text, nullable=True)
    experience_level = Column(String(50), nullable=True)
    location = Column(String(120), nullable=True)
    employment_type = Column(String(50), nullable=True)
    status = Column(String(20), nullable=False, server_default="draft")
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


class JobStage(Base):
    __tablename__ = "job_stages"

    stage_id = Column(Integer, primary_key=True, autoincrement=True)
    job_id = Column(Integer, nullable=False)
    stage_name = Column(String(80), nullable=False)
    stage_order = Column(Integer, nullable=False)