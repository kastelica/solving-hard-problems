begin;
alter table shp.automation_settings add column reactive_enabled boolean not null default true;
alter table shp.automation_settings add column news_enabled boolean not null default true;
alter table shp.automation_settings add column last_reaction_at timestamptz;

create table shp.news_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null check(char_length(name) between 2 and 120),
  url text not null,
  feed_url text,
  target_id text not null references shp.automation_targets(id),
  enabled boolean not null default true,
  last_checked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique(url,target_id)
);
create table shp.news_articles (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references shp.news_sources(id) on delete cascade,
  url text not null,
  title text not null,
  summary text,
  published_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique(source_id,url)
);
create index news_articles_recent on shp.news_articles(created_at desc);

create table shp.brain_events (
  id bigint generated always as identity primary key,
  entity_table text not null,
  entity_id text not null,
  issue_id integer references shp.issues(id) on delete set null,
  event_type text not null,
  status text not null default 'pending' check(status in ('pending','processing','completed','ignored','failed')),
  attempts integer not null default 0,
  claim_run uuid references shp.automation_runs(id),
  claimed_at timestamptz,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  decision jsonb,
  item_id uuid references shp.automation_items(id) on delete set null,
  error text
);
create unique index brain_pending_subject on shp.brain_events(entity_table,entity_id) where status='pending';
create index brain_events_work on shp.brain_events(status,created_at);

create function shp.brain_capture_change() returns trigger
language plpgsql security invoker set search_path=pg_catalog,shp as $$
declare record jsonb:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end; subject text; issue integer; post_author text;
begin
  -- Ignore automation writes so the observer cannot create an AI feedback loop.
  if tg_table_name='posts' then
    if record->>'author'='SHP AI' or (record->>'example')::boolean then return new; end if;
    if tg_op='UPDATE' and (record->>'body') is not distinct from (to_jsonb(old)->>'body') then return new; end if;
    issue:=(record->>'issue_id')::integer;
  elsif tg_table_name='issues' then
    if record->'metadata'->>'author'='SHP AI' or (record->>'illustrative')::boolean or coalesce(record->>'status','published') not in ('','published') then return new; end if;
    issue:=(record->>'id')::integer;
  elsif tg_table_name='events' then
    if (record->>'ai_generated')::boolean or (record->>'illustrative')::boolean then return new; end if;
    issue:=(record->>'issue_id')::integer;
  elsif tg_table_name in ('plans','idea_steps','votes','idea_supporters','idea_priority') then
    select p.issue_id,p.author into issue,post_author from shp.posts p where p.id=(record->>'post_id')::integer;
    if tg_table_name='plans' and post_author='SHP AI' then return new; end if;
  elsif tg_table_name='automation_place_requests' then
    subject:=record->>'target_id';
  end if;
  subject:=coalesce(subject,record->>'id',record->>'post_id');
  if subject is null then return new; end if;
  if tg_op='DELETE' then issue:=null; end if;
  insert into shp.brain_events(entity_table,entity_id,issue_id,event_type)
  values(tg_table_name,subject,issue,lower(tg_op))
  on conflict(entity_table,entity_id) where status='pending' do update set last_seen_at=now(),event_type=excluded.event_type,issue_id=coalesce(excluded.issue_id,brain_events.issue_id);
  return new;
end $$;

do $$ declare tbl text; begin
  foreach tbl in array array['issues','posts','plans','events','locations','idea_steps','votes','idea_supporters','idea_priority','automation_place_requests','news_articles'] loop
    execute format('create trigger brain_observe after insert or update or delete on shp.%I for each row execute function shp.brain_capture_change()',tbl);
  end loop;
end $$;

create function shp.brain_claim_events(p_run_id uuid,p_limit integer default 5)
returns setof shp.brain_events language plpgsql security invoker set search_path=pg_catalog,shp as $$
declare cfg shp.automation_settings; allowance integer;
begin
  select * into cfg from shp.automation_settings where id and enabled and lock_token=p_run_id and lock_until>now() for update;
  if not found then return; end if;
  select greatest(0,40-coalesce(sum(attempts),0))::integer into allowance from shp.brain_events
    where claimed_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
  if allowance=0 then return; end if;
  update shp.brain_events set status=case when attempts>=3 then 'failed' else 'pending' end,claim_run=null,error='Previous worker stopped before finishing.'
    where status='processing' and claimed_at<now()-interval '6 minutes';
  return query update shp.brain_events e set status='processing',claim_run=p_run_id,claimed_at=now(),attempts=e.attempts+1
    where e.id in (
      select id from (
        select id,created_at,(entity_table='news_articles') as news,
          row_number() over(partition by (entity_table='news_articles') order by created_at,id) as lane_rank
        from shp.brain_events where status='pending' and ((entity_table='news_articles' and cfg.news_enabled) or (entity_table<>'news_articles' and cfg.reactive_enabled))
      ) ranked order by ((lane_rank-1)/3),news,created_at limit least(greatest(p_limit,1),5,allowance)
    )
    returning e.*;
end $$;

create function shp.brain_should_wake() returns boolean
language sql stable security invoker set search_path=pg_catalog,shp as $$
  select exists(select 1 from shp.automation_settings cfg where id and enabled and coalesce(lock_until<now(),true)
    and (select count(*) from shp.automation_items where kind<>'meeting_search' and created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')<cfg.daily_limit
    and (select coalesce(sum(attempts),0) from shp.brain_events where claimed_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')<40
    and exists(select 1 from shp.brain_events where status='pending' and ((entity_table='news_articles' and cfg.news_enabled) or (entity_table<>'news_articles' and cfg.reactive_enabled))))
$$;

do $$ declare t text; f regprocedure; begin
  foreach t in array array['news_sources','news_articles','brain_events'] loop
    execute format('alter table shp.%I enable row level security',t);
    execute format('alter table shp.%I force row level security',t);
    execute format('revoke all on shp.%I from public,anon,authenticated',t);
    execute format('grant select,insert,update,delete on shp.%I to service_role',t);
  end loop;
  for f in select oid::regprocedure from pg_proc where pronamespace='shp'::regnamespace and proname like 'brain_%' loop
    execute format('revoke all on function %s from public,anon,authenticated',f);
    execute format('grant execute on function %s to service_role',f);
  end loop;
end $$;
grant usage,select on sequence shp.brain_events_id_seq to service_role;
revoke all on sequence shp.brain_events_id_seq from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
