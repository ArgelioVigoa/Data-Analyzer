"""GitHub Actions bridge: submit an allow-listed task to Kaggle and persist its result."""
from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any

from app.compute.kaggle_provider import KaggleProvider, KaggleProviderError


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def supabase_patch(job_id: str, values: dict[str, Any]) -> None:
    base = os.environ["SUPABASE_URL"].rstrip("/")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    body = json.dumps({**values, "updated_at": now()}).encode()
    request = urllib.request.Request(
        f"{base}/rest/v1/data_analyzer_jobs?id=eq.{job_id}",
        data=body,
        method="PATCH",
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            if response.status not in (200, 204):
                raise RuntimeError(f"Supabase returned HTTP {response.status}")
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"Could not update the job record (HTTP {exc.code})") from exc


def supabase_get_job(job_id: str) -> dict[str, Any]:
    base = os.environ["SUPABASE_URL"].rstrip("/")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    request = urllib.request.Request(
        f"{base}/rest/v1/data_analyzer_jobs?id=eq.{job_id}&select=id,job_type,payload",
        headers={"apikey": key, "Authorization": f"Bearer {key}"},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            rows = json.loads(response.read().decode("utf-8"))
    except (urllib.error.HTTPError, json.JSONDecodeError) as exc:
        raise RuntimeError("Could not retrieve the queued job from Supabase") from exc
    if not isinstance(rows, list) or len(rows) != 1:
        raise RuntimeError("The queued job was not found in Supabase")
    return rows[0]


def main() -> int:
    job_id = os.environ["DA_JOB_ID"]
    requested_type = os.environ["DA_JOB_TYPE"]
    job = supabase_get_job(job_id)
    job_type = job["job_type"]
    payload = job["payload"]
    if job_type != requested_type:
        raise ValueError("Workflow input does not match the stored job type")
    if job_type not in {"monte_carlo_pi", "descriptive_statistics"}:
        raise ValueError("Job type is not allow-listed")
    if not os.getenv("SUPABASE_URL") or not os.getenv("SUPABASE_SERVICE_ROLE_KEY"):
        raise RuntimeError("Supabase worker secrets are missing")
    if not os.getenv("KAGGLE_USERNAME") or not os.getenv("KAGGLE_API_TOKEN"):
        raise RuntimeError("Kaggle worker secrets are missing")

    provider = KaggleProvider()
    supabase_patch(job_id, {"status": "running", "started_at": now(), "error": None})
    try:
        remote = provider.submit(job_id, job_type, payload)
        kernel_ref = remote["kernel_ref"]
        supabase_patch(job_id, {"kaggle_kernel_ref": kernel_ref})

        # GitHub's job timeout is bounded. Kaggle may have its own queue delay.
        deadline = time.monotonic() + 5 * 60 * 60
        while time.monotonic() < deadline:
            status = provider.status(kernel_ref)
            if status == "completed":
                result = provider.fetch_result(kernel_ref)
                supabase_patch(job_id, {
                    "status": "completed",
                    "result": result,
                    "error": None,
                    "finished_at": now(),
                    "kaggle_kernel_ref": kernel_ref,
                })
                print(json.dumps({"job_id": job_id, "status": "completed", "kernel": kernel_ref}))
                return 0
            if status == "failed":
                raise KaggleProviderError("Kaggle reported that the kernel failed. Inspect its private logs.")
            if status == "unknown":
                print("Kaggle kernel status is not yet recognized; checking again.")
            time.sleep(30)
        raise TimeoutError("Timed out waiting for the Kaggle kernel to finish.")
    except Exception as exc:
        # Do not store credentials or raw command output in the database.
        safe_error = str(exc).replace(os.environ.get("KAGGLE_API_TOKEN", ""), "[REDACTED]")[:1000]
        try:
            supabase_patch(job_id, {
                "status": "failed",
                "error": safe_error or "Remote execution failed",
                "finished_at": now(),
            })
        except Exception as persist_error:
            print(f"Additionally failed to persist job status: {persist_error}", file=sys.stderr)
        raise


if __name__ == "__main__":
    raise SystemExit(main())
