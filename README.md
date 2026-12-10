# Data Analyzer

Scientific-data workspace for importing and inspecting experimental data, organizing scientific problems, discovering literature and progressively developing classical/quantum computing workflows.

## Application
The static frontend is published through GitHub Pages: https://argeliovigoa.github.io/Data-Analyzer/

## Python API
The FastAPI backend is in [backend/](backend/). It now includes PostgreSQL persistence, account registration and JWT login, account-isolated data, upload validation, rate limits, CORS/host restrictions, literature metadata search and PDF report export.

Read [backend/README.md](backend/README.md) for local setup and deployment. A Render Blueprint is provided at [backend/render.yaml](backend/render.yaml).

## Deployment status
The backend code and deployment blueprint are committed on `architecture/modular-refactor`. A public API is not considered deployed until a hosting provider has been connected, the private PostgreSQL connection string configured, and the health endpoint verified. The frontend remains a static site and must be connected to the API in a subsequent integration step.

## Important capability boundaries
- The original uploaded files are not retained; analysis metadata/results are stored in PostgreSQL.
- Quantum algorithm entries are candidates only; Qiskit execution is not implemented.
- Real model inference is optional and remains disabled until a provider is configured; the initial hybrid/supervised agent API and browser adapter are implemented.
- Free hosting/database plans have sleep, inactivity, capacity and backup limitations. Keep independent backups of important research data.

## Análisis de energía depositada por neutrones y asistente de IA (preparación)

La entrada **Seleccionar archivo para analizar** ofrece dos flujos: *Analizar Manualmente* (catálogo de 6 gráficos; solo el 6, «Energía depositada por neutrones», está operativo) y *Analizar con asistencia de IA* (estructura del futuro agente; **sin proveedor de IA conectado**, solo un Mock de pruebas). Ambos usan el mismo motor de gráficos y estadística. Ver [`docs/ANALYSIS_ARCHITECTURE.md`](docs/ANALYSIS_ARCHITECTURE.md) para la arquitectura, los formatos GEANT4 admitidos, el modelo físico de la simulación demostrativa (que **no es GEANT4**), los indicadores estadísticos y cómo conectar un proveedor más adelante.

Pruebas: `npm test` · `cd backend && pytest -q` · `npm run check`.


## Scientific Agent (initial hybrid + supervised architecture)

The initial agent backend is available under `backend/app/agent/`. It supports an optional local Ollama endpoint and an optional cloud OpenAI-compatible endpoint, with configurable local-first/cloud-first fallback. The authenticated API is `GET /api/v1/agent/status` and `POST /api/v1/agent/chat`. Browser code uses the `BackendAgentProvider` adapter; provider credentials remain server-side.

The first milestone is deliberately supervised: it can converse and propose next steps, but it does not execute tools or arbitrary code. No real model is enabled until provider environment variables are configured. See [docs/SCIENTIFIC_AGENT_ARCHITECTURE.md](docs/SCIENTIFIC_AGENT_ARCHITECTURE.md) and [backend/.env.agent.example](backend/.env.agent.example).
