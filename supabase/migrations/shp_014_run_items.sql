-- Per-item results for Auto runs and manual reviews.
-- Apply in the shp schema of project laoanpsatnjpawxogaqj after shp_013_auto_mode.sql.
-- Does not touch public, aaron_queue, aaron_queue_preview, or hans.
-- Service role only. Not applied by this change.

begin;

alter table shp.auto_runs
  add column if not exists checked integer not null default 0 check (checked >= 0),
  add column if not exists reviewed integer not null default 0 check (reviewed >= 0),
  add column if not exists worked integer not null default 0 check (worked >= 0),
  add column if not exists kind text not null default 'auto' check (kind in ('auto', 'review'));

create table if not exists shp.run_items (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references shp.auto_runs(id) on delete cascade,
  action text not null check (action in ('drafted', 'skipped', 'worked', 'backfilled', 'failed', 'retry')),
  title text not null,
  href text,
  reason text,
  fields text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists run_items_run on shp.run_items(run_id, created_at);

alter table shp.run_items enable row level security;
alter table shp.run_items force row level security;
revoke all on shp.run_items from public, anon, authenticated;
grant select, insert, update, delete on shp.run_items to service_role;

notify pgrst, 'reload schema';
commit;
