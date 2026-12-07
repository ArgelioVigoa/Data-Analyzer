"""Authenticated API for asynchronous scientific computation jobs."""
from datetime import datetime, timezone
from typing import Any, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import current_user
from ..config import settings
from ..database import get_db
from ..models import ComputationJob, User

router = APIRouter(prefix=settings.api_prefix + "/jobs", tags=["computation-jobs"])


class JobCreate(BaseModel):
    job_type: Literal["monte_carlo_pi", "descriptive_statistics"]
    payload: dict[str, Any] = Field(default_factory=dict)

    @field_validator("payload")
    @classmethod
    def validate_payload(cls, value, info):
        if len(str(value)) > 1_000_000:
            raise ValueError("Job payload exceeds 1 MB")
        return value


def _serialize(job: ComputationJob) -> dict[str, Any]:
    return {
        "id": job.id,
        "job_type": job.job_type,
        "status": job.status,
        "result": job.result,
        "error": job.error,
        "created_at": job.created_at.isoformat(),
        "started_at": job.started_at.isoformat() if job.started_at else None,
        "finished_at": job.finished_at.isoformat() if job.finished_at else None,
    }


@router.post("", status_code=202)
def submit_job(payload: JobCreate, user: User = Depends(current_user), db: Session = Depends(get_db)):
    # Validate limits before storing the request. The worker validates again.
    if payload.job_type == "monte_carlo_pi":
        samples = payload.payload.get("samples", 100_000)
        if not isinstance(samples, int) or isinstance(samples, bool) or not 1 <= samples <= 2_000_000:
            raise HTTPException(422, "samples must be an integer between 1 and 2,000,000")
    if payload.job_type == "descriptive_statistics":
        values = payload.payload.get("values")
        if not isinstance(values, list) or not 1 <= len(values) <= 100_000:
            raise HTTPException(422, "values must contain 1 to 100,000 numeric items")

    job = ComputationJob(
        id=str(uuid4()),
        owner_id=user.id,
        job_type=payload.job_type,
        payload=payload.payload,
        status="queued",
        created_at=datetime.now(timezone.utc),
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return _serialize(job)


@router.get("")
def list_jobs(user: User = Depends(current_user), db: Session = Depends(get_db)):
    jobs = db.scalars(
        select(ComputationJob)
        .where(ComputationJob.owner_id == user.id)
        .order_by(ComputationJob.created_at.desc())
        .limit(100)
    ).all()
    return [_serialize(job) for job in jobs]


@router.get("/{job_id}")
def get_job(job_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    job = db.scalar(
        select(ComputationJob).where(
            ComputationJob.id == job_id,
            ComputationJob.owner_id == user.id,
        )
    )
    if not job:
        raise HTTPException(404, "Computation job not found")
    return _serialize(job)
