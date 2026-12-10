# Deployment status

## Frontend

The static application is deployed from `architecture/modular-refactor` through `.github/workflows/deploy-pages.yml`. A successful GitHub Actions run and a public HTTP check are required before treating the site as live.

## Backend and remote computation

Render is **not part of the active deployment plan** because the user cannot provide a payment card for its onboarding/verification flow.

The no-card architecture is documented in `docs/NO-CARD-KAGGLE-ARCHITECTURE.md`:

- Supabase Auth + Edge Function: authenticated API entry point.
- Supabase PostgreSQL: persistent job queue and results, protected by RLS.
- GitHub Actions: on-demand coordinator and Kaggle CLI environment.
- Kaggle Kernels: remote scientific execution.

The infrastructure code has been added to `architecture/modular-refactor`, but it is not yet deployed or verified end-to-end. Required next actions include applying the SQL migration, configuring Supabase and GitHub secrets, setting the repository default branch so workflow_dispatch is available, deploying the Edge Function, and completing an authenticated Kaggle test.

## Capability boundaries

Only `monte_carlo_pi` and `descriptive_statistics` are currently allow-listed remote jobs. These are infrastructure tests, not nuclear-neutron transport, OpenMC, GEANT4 or quantum algorithm execution. Each scientific algorithm must be implemented as a bounded worker task and explicitly connected.

The existing FastAPI backend remains in the repository as a local/development and compatibility backend. The current browser sign-in flow still uses its custom FastAPI JWT; Supabase Auth and the new job adapter are not yet wired into the full application UI.

Never put Supabase service-role, GitHub or Kaggle secrets in browser code or the repository.
