# Data Analyzer — arquitectura inicial del agente científico

Estado: primera infraestructura en `architecture/modular-refactor`. El agente usa **modelo híbrido** y **autonomía supervisada**.

## Componentes

- `backend/app/agent/providers.py`: adaptadores OpenAI-compatible para Ollama local y un endpoint cloud configurable.
- `backend/app/agent/service.py`: selección híbrida, fallback y prompt científico.
- `backend/app/agent/policy.py`: validación de contexto y política fail-closed para herramientas.
- `backend/app/routers/agent.py`: endpoints autenticados de estado y conversación.
- `src/ai-core/providers/backend-agent-provider.js`: adaptador del AI Core del navegador al backend.
- `src/services/backend-client.js`: métodos HTTP del agente.

## API

- `GET /api/v1/agent/status`: informa proveedores configurados y capacidades reales.
- `POST /api/v1/agent/chat`: recibe `{message, context}` y devuelve la respuesta del proveedor seleccionado.

El endpoint requiere JWT. Las claves cloud solo se leen desde el entorno del backend. El navegador no recibe secretos.

## Configuración híbrida

Copiar las variables de `backend/.env.agent.example` al entorno del backend o configurarlas en el gestor de secretos del hosting:

- `AI_LOCAL_BASE_URL` y `AI_LOCAL_MODEL`: Ollama mediante su API compatible con OpenAI.
- `AI_CLOUD_BASE_URL`, `AI_CLOUD_MODEL`, `AI_CLOUD_API_KEY`: proveedor cloud compatible con `/chat/completions`.
- `AI_HYBRID_PREFERENCE=local_first|cloud_first`: orden de selección y fallback.

El backend debe poder alcanzar la URL de Ollama. Si el backend está desplegado en la nube, `127.0.0.1` apunta al servidor cloud, no al ordenador del usuario. Para usar Ollama en el PC, el backend también debe ejecutarse allí o disponer de una conexión de red privada segura.

## Supervisión y límites de esta etapa

- El agente puede conversar y proponer pasos; no ejecuta herramientas ni código.
- `execution_performed` es siempre `false`; `proposed_actions` está vacío.
- La política de ejecución deniega por defecto: la lista permitida de herramientas está vacía y no existe endpoint de ejecución.
- Se rechazan muestras crudas y claves en el contexto; se limita el contexto a 6000 caracteres y el mensaje a 8000.
- La inferencia no está disponible hasta configurar al menos un proveedor real. El Mock anterior sigue siendo exclusivamente una herramienta de pruebas.
- El adaptador de navegador se exporta, pero todavía no sustituye automáticamente el Mock en la interfaz. La activación debe hacerse cuando el frontend tenga BackendClient autenticado y configurado.

## Verificación

Desde `backend/`: `pytest -q`. Desde la raíz: `npm test` y `npm run check`.
