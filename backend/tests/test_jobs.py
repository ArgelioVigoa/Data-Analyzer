import uuid

from fastapi.testclient import TestClient

from app.database import Base, engine, SessionLocal
from app.main import app
from app.models import ComputationJob
from app.worker import run_once

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def account():
    email = f"{uuid.uuid4().hex}@example.org"
    assert client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "correct-horse-battery-42"},
    ).status_code == 201
    token = client.post(
        "/api/v1/auth/token",
        data={"username": email, "password": "correct-horse-battery-42"},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_job_is_queued_then_executed_and_private():
    headers = account()
    response = client.post(
        "/api/v1/jobs",
        headers=headers,
        json={"job_type": "monte_carlo_pi", "payload": {"samples": 10000, "seed": 7}},
    )
    assert response.status_code == 202
    job_id = response.json()["id"]
    assert response.json()["status"] == "queued"
    assert client.get(f"/api/v1/jobs/{job_id}").status_code == 401

    with SessionLocal() as db:
        assert run_once(db) is True

    completed = client.get(f"/api/v1/jobs/{job_id}", headers=headers)
    assert completed.status_code == 200
    assert completed.json()["status"] == "completed"
    assert completed.json()["result"]["samples"] == 10000
    assert completed.json()["result"]["execution_engine"] == "python-worker"


def test_job_limits_and_unknown_types():
    headers = account()
    too_large = client.post(
        "/api/v1/jobs",
        headers=headers,
        json={"job_type": "monte_carlo_pi", "payload": {"samples": 2_000_001}},
    )
    assert too_large.status_code == 422
    unknown = client.post(
        "/api/v1/jobs",
        headers=headers,
        json={"job_type": "run_python", "payload": {}},
    )
    assert unknown.status_code == 422


def test_kaggle_job_submission_and_result_collection(monkeypatch):
    from app.compute.kaggle_provider import KaggleProvider
    monkeypatch.setattr(KaggleProvider, "configured", property(lambda self: True))
    monkeypatch.setattr(KaggleProvider, "submit", lambda self, job_id, job_type, payload: {"kernel_ref":"researcher/da-job-test","status":"queued"})
    monkeypatch.setattr(KaggleProvider, "status", lambda self, kernel_ref: "completed")
    monkeypatch.setattr(KaggleProvider, "fetch_result", lambda self, kernel_ref: {"task":"monte_carlo_pi","samples":1000,"execution_engine":"kaggle"})
    headers=account()
    submitted=client.post("/api/v1/jobs",headers=headers,json={
        "job_type":"monte_carlo_pi","execution_provider":"kaggle","payload":{"samples":1000,"seed":9}
    })
    assert submitted.status_code==202
    assert submitted.json()["status"]=="submitted"
    assert submitted.json()["execution_provider"]=="kaggle"
    assert submitted.json()["remote_reference"]=="researcher/da-job-test"
    completed=client.get(f"/api/v1/jobs/{submitted.json()['id']}",headers=headers)
    assert completed.status_code==200
    assert completed.json()["status"]=="completed"
    assert completed.json()["result"]["execution_engine"]=="kaggle"


def test_kaggle_job_requires_backend_credentials(monkeypatch):
    from app.compute.kaggle_provider import KaggleProvider
    monkeypatch.setattr(KaggleProvider, "configured", property(lambda self: False))
    response=client.post("/api/v1/jobs",headers=account(),json={
        "job_type":"monte_carlo_pi","execution_provider":"kaggle","payload":{"samples":100}
    })
    assert response.status_code==503
