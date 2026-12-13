-- Solving Hard Problems owns the shp schema.
-- Direct Data API access is limited to service_role.
-- anon and authenticated have no privileges. RLS is enabled and forced
-- with no policies, so those roles cannot read or write rows.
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

create sequence if not exists shp.issues_id_seq start with 1000;
create sequence if not exists shp.posts_id_seq start with 1000;
create sequence if not exists shp.events_id_seq start with 1000;
create sequence if not exists shp.edges_id_seq start with 1000;

create table if not exists shp.issues (
  id integer primary key default nextval('shp.issues_id_seq'),
  slug text unique,
  status text not null default 'published',
  scope text not null,
  site_scope text,
  region_detail text,
  category text not null,
  tags text[] not null default '{}',
  title text not null,
  subtitle text,
  question text not null,
  urgency smallint not null default 3 check (urgency between 1 and 5),
  severity smallint not null default 3 check (severity between 1 and 5),
  impact smallint not null default 3 check (impact between 1 and 5),
  summary text,
  why_now text,
  root_causes text,
  key_facts_and_metrics text,
  who_is_affected text,
  key_stakeholders text,
  existing_efforts text,
  tradeoffs_and_obstacles text,
  open_questions text,
  solution_directions text,
  pilot_idea text,
  success_metric text,
  risk_note text,
  connection_note text,
  place_label text,
  latitude double precision,
  longitude double precision,
  related_slugs text[] not null default '{}',
  source_urls text[] not null default '{}',
  curation_notes text,
  last_reviewed date,
  metadata jsonb not null default '{}'::jsonb,
  interest integer not null default 0,
  signals integer not null default 0,
  background_url text,
  illustrative boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists shp.locations (
  id text primary key,
  label text not null,
  lat double precision not null,
  lng double precision not null,
  kind text not null check (kind in ('problem', 'meeting', 'idea', 'custom')),
  created_at timestamptz not null default now()
);

create table if not exists shp.posts (
  id integer primary key default nextval('shp.posts_id_seq'),
  issue_id integer not null references shp.issues (id) on delete cascade,
  kind smallint not null check (kind between 0 and 5),
  author text,
  body text not null,
  example boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists shp.plans (
  post_id integer primary key references shp.posts (id) on delete cascade,
  stage smallint not null default 0 check (stage between 0 and 4),
  metric text,
  risk text,
  sample boolean not null default false,
  parent_post_id integer references shp.posts (id) on delete set null,
  source_post_id integer references shp.posts (id) on delete set null,
  targets integer[] not null default '{}',
  sources integer[] not null default '{}',
  notes jsonb not null default '[]'::jsonb,
  unmapped boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists shp.edges (
  id integer primary key default nextval('shp.edges_id_seq'),
  from_issue integer not null references shp.issues (id) on delete cascade,
  to_issue integer not null references shp.issues (id) on delete cascade,
  reason text not null,
  unique (from_issue, to_issue)
);

create table if not exists shp.events (
  id integer primary key default nextval('shp.events_id_seq'),
  title text not null,
  format smallint not null check (format between 0 and 3),
  starts_at timestamptz not null,
  day_offset integer not null default 0,
  hour smallint not null default 12,
  minute smallint not null default 0,
  issue_id integer not null references shp.issues (id) on delete cascade,
  agenda text,
  online boolean not null default false,
  join_url text,
  illustrative boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists shp.chat_meta (
  post_id integer primary key references shp.posts (id) on delete cascade,
  type text not null check (type in ('Message', 'Question', 'Evidence', 'Concern', 'Action')),
  resolved boolean not null default false,
  example boolean not null default false,
  parent_post_id integer references shp.posts (id) on delete set null,
  place_id text,
  place_label text
);

create table if not exists shp.votes (
  id bigint generated always as identity primary key,
  client_key text not null,
  post_id integer not null references shp.posts (id) on delete cascade,
  choice text not null check (choice in ('Support', 'Oppose', 'Abstain')),
  updated_at timestamptz not null default now(),
  unique (client_key, post_id)
);

create table if not exists shp.rsvps (
  id bigint generated always as identity primary key,
  client_key text not null,
  event_id integer not null references shp.events (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (client_key, event_id)
);

create table if not exists shp.pledges (
  id bigint generated always as identity primary key,
  client_key text not null,
  amount numeric(12, 2) not null check (amount >= 1 and amount <= 100000),
  monthly boolean not null default false,
  created_at timestamptz not null default now()
);

alter sequence shp.issues_id_seq owned by shp.issues.id;
alter sequence shp.posts_id_seq owned by shp.posts.id;
alter sequence shp.events_id_seq owned by shp.events.id;
alter sequence shp.edges_id_seq owned by shp.edges.id;

create index if not exists issues_scope_idx on shp.issues (scope);
create index if not exists issues_category_idx on shp.issues (category);
create index if not exists posts_issue_idx on shp.posts (issue_id);
create index if not exists posts_kind_idx on shp.posts (kind);
create index if not exists edges_from_idx on shp.edges (from_issue);
create index if not exists edges_to_idx on shp.edges (to_issue);
create index if not exists events_issue_idx on shp.events (issue_id);
create index if not exists events_starts_idx on shp.events (starts_at);
create index if not exists chat_parent_idx on shp.chat_meta (parent_post_id);
create index if not exists votes_client_idx on shp.votes (client_key);
create index if not exists rsvps_client_idx on shp.rsvps (client_key);
create index if not exists pledges_client_idx on shp.pledges (client_key);

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'issues', 'locations', 'posts', 'plans', 'edges', 'events', 'chat_meta', 'votes', 'rsvps', 'pledges'
  ]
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

alter default privileges in schema shp revoke all on tables from public;
alter default privileges in schema shp grant select, insert, update, delete on tables to service_role;
