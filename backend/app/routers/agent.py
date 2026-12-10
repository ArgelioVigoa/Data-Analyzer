"""Authenticated API for the first hybrid, supervised scientific-agent milestone."""
from typing import Any
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from ..auth import current_user
from ..config import settings
from ..models import User
from ..agent.providers import configured_providers, ProviderUnavailable
from ..agent.service import run_agent
from ..agent.policy import validate_context

router = APIRouter(prefix=settings.api_prefix + "/agent", tags=["scientific-agent"])

class AgentChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)
    context: dict[str, Any] = Field(default_factory=dict)
    @field_validator("context")
    @classmethod
    def bounded_context(cls, value):
        try:
            return validate_context(value)
        except ValueError as exc:
            raise ValueError(str(exc)) from exc

@router.get("/status")
def agent_status(user: User = Depends(current_user)):
    providers, preference = configured_providers()
    return {
        "agent": "data-analyzer-scientific-agent",
        "architecture": "hybrid",
        "autonomy": "supervised",
        "providers": [{"id": p.provider_id, "label": p.label, "model": p.model, "enabled": True} for p in providers],
        "preference": preference,
        "inference_available": bool(providers),
        "tool_execution_available": False,
        "approval_required_for_actions": True,
    }

@router.post("/chat")
async def agent_chat(payload: AgentChatRequest, user: User = Depends(current_user)):
    try:
        return await run_agent(message=payload.message, context=payload.context)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except ProviderUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
