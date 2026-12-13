-- Profiles, outreach targets, and the promo queue.
-- Same posture as 001_shp_initial.sql: shp is service_role only.
-- anon, authenticated, and PUBLIC cannot read or write these tables.
-- The Next.js server uses the service role key, which bypasses RLS.

create schema if not exists shp;

revoke all on schema shp from public;
grant usage on schema shp to service_role;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema shp from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on schema shp from authenticated';
  end if;
end
$$;

create table if not exists shp.profiles (
  id uuid primary key,
  email text,
  handle text,
  display_name text not null default '',
  bio text,
  city text,
  skills text,
  website text,
  role text not null default 'member' check (role in ('member', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'auth' and table_name = 'users'
  ) and not exists (
    select 1 from pg_constraint where conname = 'profiles_user_fkey'
  ) then
    alter table shp.profiles
      add constraint profiles_user_fkey
      foreign key (id) references auth.users (id) on delete cascade;
  end if;
end
$$;

create unique index if not exists profiles_handle_lower_idx
  on shp.profiles (lower(handle))
  where handle is not null;

create index if not exists profiles_email_lower_idx
  on shp.profiles (lower(email));

create table if not exists shp.outreach_targets (
  id bigint generated always as identity primary key,
  name text not null,
  category text not null,
  scope text,
  contact text,
  status text not null default 'researching'
    check (status in ('researching', 'drafted', 'contacted', 'replied', 'partnered')),
  notes text,
  issue_id integer references shp.issues (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists outreach_targets_status_idx on shp.outreach_targets (status);
create index if not exists outreach_targets_issue_idx on shp.outreach_targets (issue_id);

create table if not exists shp.promo_posts (
  id bigint generated always as identity primary key,
  platform text not null
    check (platform in ('x', 'reddit', 'linkedin', 'instagram', 'nextdoor')),
  body text not null,
  link_url text,
  status text not null default 'draft'
    check (status in ('draft', 'scheduled', 'published')),
  issue_id integer references shp.issues (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists promo_posts_status_idx on shp.promo_posts (status);
create index if not exists promo_posts_issue_idx on shp.promo_posts (issue_id);

do $$
declare
  tbl text;
begin
  foreach tbl in array array['profiles', 'outreach_targets', 'promo_posts']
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
end
$$;

grant usage, select on all sequences in schema shp to service_role;
revoke all on all sequences in schema shp from public;
