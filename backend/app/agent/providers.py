"""Server-side OpenAI-compatible adapters for Ollama and cloud providers.

No provider credentials are exposed to the browser. The backend can route to a
local Ollama endpoint and/or a cloud-compatible endpoint, with controlled fallback.
"""
from dataclasses import dataclass
import os
from typing import Any
import httpx


@dataclass(frozen=True)
class ProviderConfig:
    provider_id: str
    label: str
    base_url: str
    model: str
    api_key: str = ""
    timeout_seconds: float = 45.0

    @property
    def enabled(self) -> bool:
        return bool(self.base_url and self.model and (self.provider_id == "ollama" or self.api_key))


def configured_providers() -> tuple[list[ProviderConfig], str]:
    local = ProviderConfig(
        provider_id="ollama", label="Ollama local",
        base_url=os.getenv("AI_LOCAL_BASE_URL", "http://127.0.0.1:11434/v1").rstrip("/"),
        model=os.getenv("AI_LOCAL_MODEL", ""), timeout_seconds=float(os.getenv("AI_LOCAL_TIMEOUT", "45")),
    )
    cloud = ProviderConfig(
        provider_id="cloud", label=os.getenv("AI_CLOUD_LABEL", "Cloud OpenAI-compatible"),
        base_url=os.getenv("AI_CLOUD_BASE_URL", "").rstrip("/"),
        model=os.getenv("AI_CLOUD_MODEL", ""), api_key=os.getenv("AI_CLOUD_API_KEY", ""),
        timeout_seconds=float(os.getenv("AI_CLOUD_TIMEOUT", "45")),
    )
    preference = os.getenv("AI_HYBRID_PREFERENCE", "local_first").strip().lower()
    providers = [local, cloud] if preference != "cloud_first" else [cloud, local]
    return [provider for provider in providers if provider.enabled], preference


class ProviderUnavailable(RuntimeError):
    pass


async def generate_with_provider(provider: ProviderConfig, *, messages: list[dict[str, str]], context: dict[str, Any]) -> dict[str, Any]:
    system_context = "Contexto científico resumido (datos seleccionados por el usuario):\\n" + __import__("json").dumps(context, ensure_ascii=False)
    provider_messages = list(messages)
    if provider_messages and provider_messages[0].get("role") == "system":
        provider_messages[0] = {**provider_messages[0], "content": provider_messages[0]["content"] + "\\n\\n" + system_context}
    else:
        provider_messages.insert(0, {"role": "system", "content": system_context})
    payload = {
        "model": provider.model,
        "messages": provider_messages,
        "temperature": 0.2,
        "stream": False,
    }
    headers = {"Content-Type": "application/json"}
    if provider.api_key:
        headers["Authorization"] = f"Bearer {provider.api_key}"
    url = provider.base_url + "/chat/completions"
    try:
        async with httpx.AsyncClient(timeout=provider.timeout_seconds) as client:
            response = await client.post(url, json=payload, headers=headers)
            response.raise_for_status()
            data = response.json()
        text = data["choices"][0]["message"]["content"]
        if not isinstance(text, str) or not text.strip():
            raise ValueError("El proveedor devolvió una respuesta vacía o no textual.")
        return {"text": text.strip(), "provider": provider.provider_id, "model": provider.model}
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
        raise ProviderUnavailable(f"{provider.label}: {type(exc).__name__}") from exc
