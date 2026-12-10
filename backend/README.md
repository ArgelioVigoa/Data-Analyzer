# Data Analyzer Backend

FastAPI backend for scientific data inspection, account-isolated datasets, scientific problem records, quantum-method candidate metadata, literature metadata search and PDF export.

## Local setup

Python 3.11+:

```bash
cd backend
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Open `http://localhost:8000/docs`. Local development defaults to SQLite. Set `DATABASE_URL` to PostgreSQL to test the production database path.

## Authentication and API usage

1. Register: `POST /api/v1/auth/register` with JSON `{"email":"you@example.org","password":"at-least-10-characters"}`.
2. Login: `POST /api/v1/auth/token` using form fields `username` (the email) and `password`.
3. Send `Authorization: Bearer <access_token>` on private endpoints.

Passwords are hashed with Argon2. Access tokens are signed JWTs and expire after 60 minutes. Dataset, problem and comparison records are isolated by account. The original uploaded file is discarded after processing; its analysis result and metadata are stored in PostgreSQL.

## Endpoints

- `GET /health` — checks database connectivity.
- `POST /api/v1/auth/register`, `POST /api/v1/auth/token`.
- `POST /api/v1/files/analyze` — authenticated multipart upload: CSV, TSV, XLSX, XLS, JSON.
- `GET /api/v1/datasets`, `GET /api/v1/datasets/{id}`.
- `POST /api/v1/problems`, `GET /api/v1/problems`, `GET /api/v1/problems/{id}`.
- `GET /api/v1/quantum/algorithms`, `POST /api/v1/quantum/recommend`.
- `POST /api/v1/research/search`.
- `POST /api/v1/comparisons`, `GET /api/v1/comparisons`, `GET /api/v1/comparisons/{id}`.
- `POST /api/v1/reports/pdf`.

## Security controls

- Argon2 password hashing; signed, expiring JWT access tokens.
- Authenticated, account-scoped access to user datasets, problems, comparisons, research and report generation.
- Per-IP rate limits for registration, login, uploads and literature search.
- Strict CORS origin allowlist and TrustedHost validation.
- Upload extension allowlist, 25 MB default cap, row/column limits and server-generated dataset IDs.
- Response security headers and no-store for API responses.
- No API secret is embedded in the browser frontend.

Rate limits currently use in-process memory storage. For multiple API instances, replace this with a shared Redis-compatible limiter store. Add email verification, password reset, audit logs and a formal retention policy before opening registration to a broad public audience.

## Persistent database

Set `DATABASE_URL` to a PostgreSQL connection string. The app normalizes standard PostgreSQL URLs to psycopg 3. Tables are created on service startup for this initial schema. Use a versioned Alembic migration workflow before changing deployed schemas.

A free Supabase project can provide managed PostgreSQL for a prototype (500 MB on the current published Free pricing; projects can pause after a week of inactivity and backups are not included). Export database backups regularly. Do not use Render's free PostgreSQL for long-lived records: Render documents that its free databases expire after 30 days.

## Render deployment

1. Create a Supabase project and copy its PostgreSQL connection string (use the provider's recommended connection/pooler URI; keep the password private).
2. In Render, choose **New → Blueprint**, connect this repository and select branch `architecture/modular-refactor`. Blueprint file: `backend/render.yaml`.
3. Confirm the service is named `data-analyzer-api`. In its environment, set `DATABASE_URL` to the Supabase PostgreSQL URI. Render generates `JWT_SECRET_KEY`; keep it private.
4. Deploy. Render provides a public `onrender.com` URL. Verify `/health` returns `{"status":"ok","database":"connected",...}` and open `/docs`.
5. If you use a different frontend domain, update `FRONTEND_ORIGINS` to that exact origin.

Free Render web services sleep after 15 minutes without traffic and may take about a minute to wake. This is a prototype hosting path, not an uptime guarantee. Never commit database URLs, JWT secrets or credentials.

## Current scientific limitations

The quantum registry is descriptive and preliminary matching is heuristic. No Qiskit circuits are run, no quantum advantage is established, and classical-vs-quantum results must come from measured validated runs. Literature search returns metadata, not a guarantee of full-text access or relevance.


## Asynchronous computation jobs (new)

The API now persists computation requests in the `computation_jobs` table and a separate worker process executes them. This separates HTTP request handling from scientific work.

Start the worker in a second terminal (using the same environment variables and PostgreSQL database as the API):

```bash
cd backend
python -m app.worker
```

Authenticated endpoints:
- `POST /api/v1/jobs` — enqueue a bounded task; returns HTTP 202.
- `GET /api/v1/jobs` — list the current account's jobs.
- `GET /api/v1/jobs/{id}` — inspect status and result.

Initial worker task types:
- `monte_carlo_pi`: reproducible Monte Carlo benchmark, 1–2,000,000 samples.
- `descriptive_statistics`: descriptive statistics for 1–100,000 finite numeric values.

Example request:

```json
{"job_type":"monte_carlo_pi","payload":{"samples":250000,"seed":42}}
```

The worker is intentionally a separate process. It is not started inside FastAPI, because web-process restarts and multiple API replicas must not silently create duplicate worker loops. The database queue is a first integration milestone, not yet a managed distributed queue: use one worker process initially. PostgreSQL row locks protect claims on supported databases; SQLite is for local development only.

### Hosting boundary

A free API host and a free compute worker are separate concerns. A host may suspend a free web process or prohibit background workers. The repository includes the worker entry point, but it is **not remotely running until a compute host is configured and its worker process is started against the same PostgreSQL database**. No provider credentials are committed. Keep the API and worker on the same trusted private network where possible; do not expose database credentials to the browser.

The current task registry is a safe demonstration scaffold, not a GEANT4, OpenMC, Qiskit or arbitrary-code execution service. Add each scientific engine as a reviewed worker task with explicit CPU, RAM, time and input limits. For production queue durability, add stale-job recovery, retry/backoff, job cancellation and object storage for large inputs/results.

## Scientific agent (hybrid + supervised)

The initial agent API is authenticated and requires the existing JWT:
- `GET /api/v1/agent/status` — configured providers and capability status.
- `POST /api/v1/agent/chat` — message plus bounded scientific context.

Configure optional providers using `backend/.env.agent.example`. Ollama uses its OpenAI-compatible `/v1/chat/completions` endpoint; cloud providers must expose the same chat-completions contract. `AI_HYBRID_PREFERENCE` accepts `local_first` or `cloud_first`. Cloud API keys are read only by the backend process and must be stored as server environment secrets.

The backend must be able to reach the local Ollama URL. A cloud-hosted backend's `127.0.0.1` is not the user's PC. In this milestone the agent only converses and proposes: it does not execute tools, generated code or simulations. All action execution remains disabled until a separately reviewed allow-list and approval workflow are implemented.

See [the architecture note](../docs/SCIENTIFIC_AGENT_ARCHITECTURE.md).


## Remote computation with Kaggle

The backend includes an opt-in Kaggle Kernels provider for the bounded job types
already exposed by the computation API. It does **not** execute arbitrary user
Python, shell commands, or arbitrary notebook source. The first integration
milestone supports `monte_carlo_pi` and `descriptive_statistics` only. These
are integration/benchmark tasks, not a neutron-transport physics engine.

Configure these variables on the **backend service only**:
- `KAGGLE_USERNAME`: your Kaggle profile username (not your email address).
- `KAGGLE_API_TOKEN`: token generated in Kaggle Account → Settings → API.
- `KAGGLE_CLI_PATH`: optional CLI executable path; defaults to `kaggle`.
- `KAGGLE_CLI_TIMEOUT_SECONDS`: optional CLI command timeout; defaults to 300.

The current official Kaggle CLI accepts the settings-page token through
`KAGGLE_API_TOKEN`. It supports pushing private script kernels, checking status
and downloading output. See the official
[Kaggle CLI authentication guide](https://github.com/Kaggle/kaggle-cli/blob/main/docs/README.md)
and [kernel command reference](https://github.com/Kaggle/kaggle-cli/blob/main/docs/kernels.md).

Authenticated endpoints:
- `GET /api/v1/compute/providers` — reports provider configuration without revealing credentials.
- `POST /api/v1/compute/providers/kaggle/test` — performs a live authenticated CLI check.
- `POST /api/v1/jobs` with `execution_provider: "kaggle"` — submits an allow-listed task.
- `GET /api/v1/jobs/{id}` — refreshes remote status and collects `result.json` after completion.

Example:
```json
{"job_type":"monte_carlo_pi","execution_provider":"kaggle","payload":{"samples":250000,"seed":42}}
```

A Kaggle job is submitted by the API process; the existing local database worker
does not execute Kaggle jobs. Each remote job gets a private kernel identifier,
and its result is stored against the owning Data Analyzer account. A persistent
backend database is required to retain job ownership and remote references.
Kernels remain private in the Kaggle account for provenance; define retention
and cleanup before offering this to multiple users.

### Kaggle readiness boundary

Mocked tests verify the adapter and job lifecycle without requiring credentials.
A live connection is **not** verified until the backend has both environment
variables, the Kaggle CLI is installed, and
`POST /api/v1/compute/providers/kaggle/test` succeeds. Actual execution also
depends on Kaggle account eligibility, quotas, kernel availability and network
access from the backend. Only the two listed job types are enabled at this stage.
