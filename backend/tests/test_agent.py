import asyncio
import uuid
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.agent import service
from app.agent.policy import validate_context, require_approval
from app.agent.providers import ProviderUnavailable

client = TestClient(app)

def account_headers():
    email = f"{uuid.uuid4().hex}@example.org"
    assert client.post("/api/v1/auth/register", json={"email": email, "password": "correct-horse-battery-42"}).status_code == 201
    token = client.post("/api/v1/auth/token", data={"username": email, "password": "correct-horse-battery-42"}).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}

def test_context_rejects_raw_samples_and_credentials():
    with pytest.raises(ValueError, match="values"):
        validate_context({"dataset": {"values": [1, 2, 3]}})
    with pytest.raises(ValueError, match="api_key"):
        validate_context({"api_key": "never-send-this"})
    assert validate_context({"objective": "fit T2", "indicators": [{"name": "mean", "value": 2.1}]})["objective"] == "fit T2"

def test_supervised_policy_fails_closed():
    with pytest.raises(PermissionError, match="no está habilitada"):
        require_approval(approved=True, tool_name="execute_python")
    with pytest.raises(PermissionError, match="aprobación explícita"):
        require_approval(approved=False, tool_name="disabled-tool")

def test_hybrid_provider_falls_back_from_local_to_cloud(monkeypatch):
    monkeypatch.setenv("AI_HYBRID_PREFERENCE", "local_first")
    monkeypatch.setenv("AI_LOCAL_MODEL", "local-model")
    monkeypatch.setenv("AI_CLOUD_BASE_URL", "https://example.invalid/v1")
    monkeypatch.setenv("AI_CLOUD_MODEL", "cloud-model")
    monkeypatch.setenv("AI_CLOUD_API_KEY", "test-only-secret")
    calls = []
    async def fake_generate(provider, *, messages, context):
        calls.append(provider.provider_id)
        if provider.provider_id == "ollama":
            raise ProviderUnavailable("local unavailable")
        return {"text": "respuesta", "provider": provider.provider_id, "model": provider.model}
    monkeypatch.setattr(service, "generate_with_provider", fake_generate)
    result = asyncio.run(service.run_agent(message="Analiza el ajuste", context={"objective": "T2"}))
    assert calls == ["ollama", "cloud"]
    assert result["provider"] == "cloud"
    assert result["autonomy"] == "supervised"
    assert result["execution_performed"] is False
    assert result["approval_required_for_actions"] is True

def test_agent_api_requires_auth_and_reports_provider_state(monkeypatch):
    monkeypatch.delenv("AI_LOCAL_MODEL", raising=False)
    monkeypatch.delenv("AI_CLOUD_BASE_URL", raising=False)
    monkeypatch.delenv("AI_CLOUD_MODEL", raising=False)
    monkeypatch.delenv("AI_CLOUD_API_KEY", raising=False)
    assert client.get("/api/v1/agent/status").status_code == 401
    headers = account_headers()
    status = client.get("/api/v1/agent/status", headers=headers)
    assert status.status_code == 200
    assert status.json()["architecture"] == "hybrid"
    assert status.json()["autonomy"] == "supervised"
    assert status.json()["inference_available"] is False
    response = client.post("/api/v1/agent/chat", headers=headers, json={"message": "Hola", "context": {}})
    assert response.status_code == 503
