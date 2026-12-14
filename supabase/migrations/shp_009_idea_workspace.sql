-- Idea workspace: steps, supporters, and a meeting linked to an idea.
-- Ideas stay rows in shp.posts (kind 3). shp stays service_role only.
-- This file does not touch public, grants outside shp, or policies.
-- Idempotent: safe to run more than once.

alter table shp.events add column if not exists idea_post_id integer;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'events_idea_post_id_fkey'
      and conrelid = 'shp.events'::regclass
  ) then
    alter table shp.events
      add constraint events_idea_post_id_fkey
      foreign key (idea_post_id) references shp.posts (id) on delete set null;
  end if;
end $$;

create index if not exists events_idea_post_idx
  on shp.events (idea_post_id)
  where idea_post_id is not null;

create table if not exists shp.idea_steps (
  id bigint generated always as identity primary key,
  post_id integer not null references shp.posts (id) on delete cascade,
  label text not null,
  done boolean not null default false,
  position integer not null default 0,
  client_key text,
  user_id uuid,
  suggested boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'idea_steps_label_len'
      and conrelid = 'shp.idea_steps'::regclass
  ) then
    alter table shp.idea_steps
      add constraint idea_steps_label_len
      check (char_length(label) between 1 and 140);
  end if;
end $$;

create index if not exists idea_steps_post_idx on shp.idea_steps (post_id, position);

create table if not exists shp.idea_supporters (
  id bigint generated always as identity primary key,
  post_id integer not null references shp.posts (id) on delete cascade,
  client_key text not null,
  user_id uuid,
  role text not null default 'supporter',
  created_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'idea_supporters_post_client'
      and conrelid = 'shp.idea_supporters'::regclass
  ) then
    alter table shp.idea_supporters
      add constraint idea_supporters_post_client unique (post_id, client_key);
  end if;
  if not exists (
    select 1
    from pg_constraint
    where conname = 'idea_supporters_role_check'
      and conrelid = 'shp.idea_supporters'::regclass
  ) then
    alter table shp.idea_supporters
      add constraint idea_supporters_role_check
      check (role in ('supporter', 'helper', 'lead'));
  end if;
end $$;

create index if not exists idea_supporters_client_idx on shp.idea_supporters (client_key);

do $$
declare
  tbl text;
begin
  foreach tbl in array array['idea_steps', 'idea_supporters']
  loop
    execute format('alter table shp.%I enable row level security', tbl);
    execute format('alter table shp.%I force row level security', tbl);
    execute format('revoke all on table shp.%I from public', tbl);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on table shp.%I from anon', tbl);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on table shp.%I from authenticated', tbl);
    end if;
    execute format('grant select, insert, update, delete on table shp.%I to service_role', tbl);
  end loop;
end $$;

grant usage, select on all sequences in schema shp to service_role;
revoke all on all sequences in schema shp from public;
