"""Run the persistent database-backed computation queue.

Start with: python -m app.worker
Run this as a separate process/service from the FastAPI web process.
"""
from __future__ import annotations

import logging
import os
import time
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import Base, SessionLocal, engine
from .models import ComputationJob
from .services.job_runner import execute_job

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("data-analyzer-worker")
POLL_SECONDS = max(1, int(os.getenv("WORKER_POLL_SECONDS", "3")))


def run_once(db: Session) -> bool:
    query = (
        select(ComputationJob)
        .where(ComputationJob.status == "queued")
        .order_by(ComputationJob.created_at.asc())
        .with_for_update(skip_locked=True)
    )
    job = db.scalars(query).first()
    if job is None:
        return False

    job.status = "running"
    job.started_at = datetime.now(timezone.utc)
    job.attempts += 1
    db.commit()
    db.refresh(job)
    job_id, job_type, payload = job.id, job.job_type, job.payload

    try:
        result = execute_job(job_type, payload)
        current = db.get(ComputationJob, job_id)
        if current:
            current.status = "completed"
            current.result = result
            current.error = None
            current.finished_at = datetime.now(timezone.utc)
            db.commit()
        logger.info("Completed job %s (%s)", job_id, job_type)
    except Exception as exc:
        db.rollback()
        current = db.get(ComputationJob, job_id)
        if current:
            current.status = "failed"
            current.error = str(exc)[:1000]
            current.finished_at = datetime.now(timezone.utc)
            db.commit()
        logger.exception("Job %s failed", job_id)
    return True


def main() -> None:
    Base.metadata.create_all(bind=engine)
    logger.info("Data Analyzer worker started; polling every %s seconds", POLL_SECONDS)
    while True:
        try:
            with SessionLocal() as db:
                worked = run_once(db)
            if not worked:
                time.sleep(POLL_SECONDS)
        except Exception:
            logger.exception("Worker loop error")
            time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
