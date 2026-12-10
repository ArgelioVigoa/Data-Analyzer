# Kaggle remote execution setup

> **Superseded deployment path:** the former Render Blueprint instructions are no longer the active plan because Render requires a payment card for this user's setup. Do not create a Render service using this guide.

Use the no-card architecture instead:

- Full architecture and setup: [NO-CARD-KAGGLE-ARCHITECTURE.md](./NO-CARD-KAGGLE-ARCHITECTURE.md)
- Supabase schema: `supabase/migrations/202612090001_create_computation_jobs.sql`
- Supabase Edge Function: `supabase/functions/data-analyzer/index.ts`
- GitHub Actions worker: `.github/workflows/kaggle-worker.yml`
- Worker implementation: `backend/scripts/kaggle_actions_worker.py`

Kaggle credentials must be stored as GitHub Actions repository secrets. The GitHub token used by the Edge Function must be stored as a Supabase Edge Function secret. Never commit credentials or paste them into chat.

The original FastAPI Kaggle adapter remains available for local development and compatibility. The new Supabase/Actions route is prepared in code but requires the setup steps and end-to-end test in the new architecture guide before it can be called functional.
