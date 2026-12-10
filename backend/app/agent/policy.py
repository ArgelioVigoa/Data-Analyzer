"""Execution policy for the first supervised-agent milestone."""
from typing import Any

AUTONOMY_MODE = "supervised"
ALLOWED_TOOL_NAMES: frozenset[str] = frozenset()


def validate_context(context: Any, *, max_chars: int = 6000) -> dict:
    """Accept bounded, summarized context only; reject raw samples and credentials."""
    if not isinstance(context, dict):
        raise ValueError("context debe ser un objeto JSON")
    forbidden = {"values", "rows", "raw", "sample", "edepmev", "api_key", "apikey", "token", "secret", "password", "authorization"}

    def walk(value: Any) -> None:
        if isinstance(value, dict):
            for key, child in value.items():
                normalized = str(key).lower().replace("-", "_")
                if normalized in forbidden:
                    raise ValueError(f"context no puede contener «{key}»")
                walk(child)
        elif isinstance(value, list):
            for child in value:
                walk(child)

    walk(context)
    import json
    if len(json.dumps(context, ensure_ascii=False, default=str)) > max_chars:
        raise ValueError(f"context supera el límite de {max_chars} caracteres")
    return context


def require_approval(*, approved: bool, tool_name: str) -> None:
    """Fail closed: no tool can execute without explicit approval and allow-listing."""
    if tool_name not in ALLOWED_TOOL_NAMES:
        raise PermissionError(f"La herramienta «{tool_name}» no está habilitada en esta versión.")
    if approved is not True:
        raise PermissionError("Se requiere aprobación explícita del usuario.")
