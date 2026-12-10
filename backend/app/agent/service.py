"""Hybrid provider selection and supervised response orchestration."""
from typing import Any
from .policy import AUTONOMY_MODE, validate_context
from .providers import configured_providers, generate_with_provider, ProviderUnavailable

SYSTEM_PROMPT = """Eres el asistente científico de Data Analyzer. Ayudas a comprender datos y problemas físicos, propones análisis clásicos o cuánticos solo cuando estén justificados y distingues hechos, hipótesis y limitaciones. No afirmes haber ejecutado código, búsquedas, simulaciones ni acciones que no se hayan realizado. No inventes resultados ni bibliografía. En modo supervisado, presenta los siguientes pasos como propuestas y espera autorización explícita antes de cualquier acción externa. No solicites ni reveles claves, contraseñas o credenciales."""


async def run_agent(*, message: str, context: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(message, str) or not message.strip() or len(message) > 8000:
        raise ValueError("message debe contener entre 1 y 8000 caracteres")
    safe_context = validate_context(context)
    providers, preference = configured_providers()
    if not providers:
        raise ProviderUnavailable("No hay proveedor configurado. Configure Ollama local o un proveedor cloud en el entorno del backend.")
    messages = [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": message.strip()}]
    failures: list[str] = []
    for provider in providers:
        try:
            result = await generate_with_provider(provider, messages=messages, context=safe_context)
            return {
                **result,
                "is_mock": False,
                "autonomy": AUTONOMY_MODE,
                "execution_performed": False,
                "proposed_actions": [],
                "approval_required_for_actions": True,
                "fallback_preference": preference,
            }
        except ProviderUnavailable as exc:
            failures.append(str(exc))
    raise ProviderUnavailable("No fue posible obtener respuesta de los proveedores configurados: " + "; ".join(failures))
