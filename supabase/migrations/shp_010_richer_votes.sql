-- Richer idea votes and one "Try this first" pick per person per problem.
-- shp.votes already stores choice text. This file adds an optional reason,
-- rewrites older choice labels, and tightens the check to Support / Not yet / Abstain.
-- shp.idea_priority holds one pick per (issue, client).
-- shp stays service_role only. This file does not touch public.

alter table shp.votes add column if not exists reason text;

update shp.votes
set reason = left(reason, 280)
where reason is not null and char_length(reason) > 280;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'votes_reason_len'
      and conrelid = 'shp.votes'::regclass
  ) then
    alter table shp.votes
      add constraint votes_reason_len
      check (reason is null or char_length(reason) <= 280);
  end if;
end $$;

do $$
declare
  old_name text;
begin
  for old_name in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'shp.votes'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%choice%'
  loop
    execute format('alter table shp.votes drop constraint %I', old_name);
  end loop;
end $$;

update shp.votes
set choice = 'Support'
where lower(btrim(choice)) in ('yes', 'y', 'thumbs up', 'thumb up', 'thumbs-up', 'thumbsup', '👍', '+1')
   or (lower(btrim(choice)) = 'support' and choice <> 'Support');

update shp.votes
set choice = 'Not yet'
where choice in ('Oppose', 'Needs work', 'Not convinced', 'No')
   or lower(btrim(choice)) in ('no', 'n', 'oppose', 'needs work', 'not convinced', 'not yet', 'notyet', '👎');

update shp.votes
set choice = 'Abstain'
where lower(btrim(choice)) = 'abstain' and choice <> 'Abstain';

update shp.votes
set choice = 'Not yet'
where choice not in ('Support', 'Not yet', 'Abstain');

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'votes_choice_check'
      and conrelid = 'shp.votes'::regclass
  ) then
    alter table shp.votes
      add constraint votes_choice_check
      check (choice in ('Support', 'Not yet', 'Abstain'));
  end if;
end $$;

create table if not exists shp.idea_priority (
  id bigint generated always as identity primary key,
  issue_id integer not null references shp.issues (id) on delete cascade,
  post_id integer not null references shp.posts (id) on delete cascade,
  client_key text not null,
  user_id uuid,
  created_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'idea_priority_issue_client'
      and conrelid = 'shp.idea_priority'::regclass
  ) then
    alter table shp.idea_priority
      add constraint idea_priority_issue_client unique (issue_id, client_key);
  end if;
end $$;

create index if not exists idea_priority_post_idx on shp.idea_priority (post_id);
create index if not exists idea_priority_client_idx on shp.idea_priority (client_key);

do $$
begin
  execute 'alter table shp.idea_priority enable row level security';
  execute 'alter table shp.idea_priority force row level security';
  execute 'revoke all on table shp.idea_priority from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table shp.idea_priority from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table shp.idea_priority from authenticated';
  end if;
  execute 'grant select, insert, update, delete on table shp.idea_priority to service_role';
end $$;

grant usage, select on all sequences in schema shp to service_role;
revoke all on all sequences in schema shp from public;
