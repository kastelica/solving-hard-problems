-- Newsletter subscribers.
-- Same posture as 001_shp_initial.sql: shp is service_role only.
-- RLS is enabled and forced, with no policies.
-- anon, authenticated, and PUBLIC cannot read or write this table.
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

create table if not exists shp.subscribers (
  id bigserial primary key,
  email text not null,
  source text not null check (source in ('popup', 'fab', 'support')),
  page_path text,
  place text,
  user_id uuid,
  created_at timestamptz not null default now(),
  unsubscribed_at timestamptz,
  constraint subscribers_email_lower_chk check (email = lower(email) and char_length(email) <= 254)
);

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'auth' and table_name = 'users'
  ) and not exists (
    select 1 from pg_constraint where conname = 'subscribers_user_fkey'
  ) then
    alter table shp.subscribers
      add constraint subscribers_user_fkey
      foreign key (user_id) references auth.users (id) on delete set null;
  end if;
end
$$;

create unique index if not exists subscribers_email_lower_idx
  on shp.subscribers (lower(email));

create index if not exists subscribers_created_idx
  on shp.subscribers (created_at desc);

create index if not exists subscribers_user_idx
  on shp.subscribers (user_id)
  where user_id is not null and unsubscribed_at is null;

alter table shp.subscribers enable row level security;
alter table shp.subscribers force row level security;

revoke all on table shp.subscribers from public;
revoke all on sequence shp.subscribers_id_seq from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table shp.subscribers from anon';
    execute 'revoke all on sequence shp.subscribers_id_seq from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table shp.subscribers from authenticated';
    execute 'revoke all on sequence shp.subscribers_id_seq from authenticated';
  end if;
end
$$;

grant select, insert, update, delete on table shp.subscribers to service_role;
grant usage, select on sequence shp.subscribers_id_seq to service_role;
