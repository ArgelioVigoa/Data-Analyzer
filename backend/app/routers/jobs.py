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
from ..compute.kaggle_provider import KaggleProvider, KaggleProviderError

router = APIRouter(prefix=settings.api_prefix + "/jobs", tags=["computation-jobs"])


class JobCreate(BaseModel):
    job_type: Literal["monte_carlo_pi", "descriptive_statistics"]
    payload: dict[str, Any] = Field(default_factory=dict)
    execution_provider: Literal["local", "kaggle"] = "local"

    @field_validator("payload")
    @classmethod
    def validate_payload(cls, value, info):
        if len(str(value)) > 1_000_000:
            raise ValueError("Job payload exceeds 1 MB")
        return value


def _execution_metadata(job: ComputationJob) -> dict[str, Any]:
    value = job.payload if isinstance(job.payload, dict) else {}
    metadata = value.get("_data_analyzer_execution", {})
    return metadata if isinstance(metadata, dict) else {}


def _serialize(job: ComputationJob) -> dict[str, Any]:
    metadata = _execution_metadata(job)
    return {
        "id": job.id,
        "job_type": job.job_type,
        "execution_provider": metadata.get("provider", "local"),
        "remote_reference": metadata.get("kernel_ref"),
        "provider_status": metadata.get("remote_status"),
        "status": job.status,
        "result": job.result,
        "error": job.error,
        "created_at": job.created_at.isoformat(),
        "started_at": job.started_at.isoformat() if job.started_at else None,
        "finished_at": job.finished_at.isoformat() if job.finished_at else None,
    }


@router.post("", status_code=202)
def submit_job(payload: JobCreate, user: User = Depends(current_user), db: Session = Depends(get_db)):
    # Validate bounded, allow-listed tasks before storing or dispatching them.
    if "_data_analyzer_execution" in payload.payload:
        raise HTTPException(422, "Reserved execution metadata key is not allowed in the job payload.")
    if payload.job_type == "monte_carlo_pi":
        samples = payload.payload.get("samples", 100_000)
        if not isinstance(samples, int) or isinstance(samples, bool) or not 1 <= samples <= 2_000_000:
            raise HTTPException(422, "samples must be an integer between 1 and 2,000,000")
    if payload.job_type == "descriptive_statistics":
        values = payload.payload.get("values")
        if not isinstance(values, list) or not 1 <= len(values) <= 100_000:
            raise HTTPException(422, "values must contain 1 to 100,000 numeric items")

    provider = KaggleProvider() if payload.execution_provider == "kaggle" else None
    if provider and not provider.configured:
        raise HTTPException(503, "Kaggle is not configured. Set KAGGLE_USERNAME and KAGGLE_API_TOKEN in the backend environment.")

    job_id = str(uuid4())
    stored_payload = payload.payload
    if provider:
        stored_payload = {
            "_data_analyzer_execution": {"provider": "kaggle", "remote_status": "submitting"},
            "input": payload.payload,
        }
    job = ComputationJob(
        id=job_id, owner_id=user.id, job_type=payload.job_type,
        payload=stored_payload, status="submitting" if provider else "queued",
        created_at=datetime.now(timezone.utc),
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    if provider:
        try:
            remote = provider.submit(job_id, payload.job_type, payload.payload)
            metadata = _execution_metadata(job)
            metadata.update({"kernel_ref": remote["kernel_ref"], "remote_status": remote.get("status", "queued")})
            job.payload = {**job.payload, "_data_analyzer_execution": metadata}
            job.status = "submitted"
            db.commit()
            db.refresh(job)
        except KaggleProviderError as exc:
            job.status = "failed"
            job.error = str(exc)[:1000]
            job.finished_at = datetime.now(timezone.utc)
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

    metadata = _execution_metadata(job)
    if metadata.get("provider") == "kaggle" and job.status in {"submitted", "queued", "running"}:
        kernel_ref = metadata.get("kernel_ref")
        if kernel_ref:
            try:
                provider = KaggleProvider()
                remote_status = provider.status(kernel_ref)
                metadata["remote_status"] = remote_status
                if remote_status == "running":
                    job.status = "running"
                elif remote_status == "completed":
                    job.result = provider.fetch_result(kernel_ref)
                    job.status = "completed"
                    job.error = None
                    job.finished_at = datetime.now(timezone.utc)
                elif remote_status == "failed":
                    job.status = "failed"
                    job.error = "Kaggle reported that the remote kernel failed. Inspect the private kernel logs in Kaggle."
                    job.finished_at = datetime.now(timezone.utc)
                job.payload = {**job.payload, "_data_analyzer_execution": metadata}
                db.commit()
                db.refresh(job)
            except KaggleProviderError:
                # A transient provider outage must not mark a valid remote run as failed.
                pass
    return _serialize(job)
