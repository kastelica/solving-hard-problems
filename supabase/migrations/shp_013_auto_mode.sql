-- Auto mode switch and run log. Service role only.
-- Apply in the shp schema of project laoanpsatnjpawxogaqj.
-- Does not touch public, aaron_queue, aaron_queue_preview, or hans.

begin;

alter table shp.automation_settings
  add column if not exists auto_enabled boolean not null default false;

create table if not exists shp.auto_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'completed', 'stopped', 'failed')),
  found integer not null default 0 check (found >= 0),
  drafted integer not null default 0 check (drafted >= 0),
  attached integer not null default 0 check (attached >= 0),
  skipped integer not null default 0 check (skipped >= 0),
  backfilled integer not null default 0 check (backfilled >= 0),
  error text,
  notes jsonb not null default '[]'::jsonb
);

alter table shp.auto_runs enable row level security;
alter table shp.auto_runs force row level security;
revoke all on shp.auto_runs from public, anon, authenticated;
grant select, insert, update, delete on shp.auto_runs to service_role;

notify pgrst, 'reload schema';
commit;
