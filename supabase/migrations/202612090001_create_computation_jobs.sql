-- Remote computation queue for Data Analyzer.
-- Clients may read only their own jobs. Inserts and updates are server-side only.
create table if not exists public.data_analyzer_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_type text not null check (job_type in ('monte_carlo_pi', 'descriptive_statistics')),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'failed')),
  result jsonb,
  error text,
  kaggle_kernel_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  constraint data_analyzer_payload_object check (jsonb_typeof(payload) = 'object')
);

create index if not exists data_analyzer_jobs_user_created_idx
  on public.data_analyzer_jobs (user_id, created_at desc);
create index if not exists data_analyzer_jobs_status_idx
  on public.data_analyzer_jobs (status, created_at);

alter table public.data_analyzer_jobs enable row level security;

drop policy if exists "Users can read their own computation jobs" on public.data_analyzer_jobs;
create policy "Users can read their own computation jobs"
  on public.data_analyzer_jobs for select
  to authenticated
  using (auth.uid() = user_id);

-- Deliberately no client INSERT/UPDATE/DELETE policies.
-- The Edge Function and GitHub Actions worker use the service-role key server-side.
