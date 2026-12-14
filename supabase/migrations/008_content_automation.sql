-- Additive migration. All automation state is service-role only.
begin;

create table shp.automation_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  daily_limit integer not null default 10 check (daily_limit between 1 and 10),
  social_enabled boolean not null default true,
  platforms text[] not null default '{}',
  lock_token uuid,
  lock_until timestamptz,
  updated_at timestamptz not null default now(),
  check (platforms <@ array['x','reddit','linkedin','instagram','nextdoor']::text[])
);
insert into shp.automation_settings(id) values (true);

create table shp.automation_targets (
  id text primary key,
  geo_level text not null check (geo_level in ('city','state','country')),
  city text,
  state text,
  country text not null,
  requested boolean not null default false,
  enabled boolean not null default true,
  min_problems integer not null default 2 check (min_problems between 1 and 10),
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  check (geo_level <> 'city' or length(trim(city)) > 0),
  check (geo_level <> 'state' or length(trim(state)) > 0)
);
create unique index automation_target_geo on shp.automation_targets
  (geo_level, lower(country), lower(coalesce(state,'')), lower(coalesce(city,'')));

create table shp.automation_place_requests (
  target_id text not null references shp.automation_targets(id) on delete cascade,
  user_id uuid not null references shp.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (target_id,user_id)
);

create table shp.automation_runs (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'running' check (status in ('running','completed','failed','interrupted')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_count integer not null default 0,
  notes jsonb not null default '[]',
  error text
);

create table shp.automation_items (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references shp.automation_runs(id),
  content_key text not null unique,
  kind text not null check (kind in ('problem','idea','chat','nudge','research_update','location','meeting','meeting_proposal','promotion','meeting_search')),
  status text not null check (status in ('published','draft','rejected','checked')),
  issue_id integer references shp.issues(id) on delete set null,
  event_id integer references shp.events(id) on delete set null,
  post_id integer references shp.posts(id) on delete set null,
  target_id text references shp.automation_targets(id) on delete set null,
  payload jsonb not null,
  sources jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index automation_items_created on shp.automation_items(created_at);
create index automation_items_issue on shp.automation_items(issue_id,kind,created_at);

create table shp.automation_deliveries (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references shp.automation_items(id) on delete cascade,
  platform text not null check (platform in ('x','reddit','linkedin','instagram','nextdoor')),
  status text not null default 'queued' check (status in ('queued','sending','published','unknown','failed')),
  idempotency_key text not null unique,
  body text not null,
  external_id text,
  external_url text,
  error text,
  attempted_at timestamptz,
  created_at timestamptz not null default now(),
  unique(item_id,platform)
);

alter table shp.events add column if not exists source_url text;
alter table shp.events add column if not exists organizer_name text;
alter table shp.events add column if not exists organizer_url text;
alter table shp.events add column if not exists source_kind text;
alter table shp.events add column if not exists verified_at timestamptz;
alter table shp.events add column if not exists ai_generated boolean not null default false;

-- One fenced lease across cron, admin runs and duplicate deliveries.
create function shp.automation_begin_run() returns uuid
language plpgsql security invoker set search_path = pg_catalog, shp as $$
declare cfg shp.automation_settings; run_id uuid;
begin
  select * into cfg from shp.automation_settings where id for update;
  if not cfg.enabled or cfg.lock_until > now() then return null; end if;
  update shp.automation_runs set status='interrupted',finished_at=now(),error='Lease expired before completion.' where status='running';
  update shp.automation_deliveries set status='unknown',error='Worker stopped before recording a publishing receipt. Reconcile before retrying.' where status='sending' and attempted_at<now()-interval '6 minutes';
  insert into shp.automation_runs default values returning id into run_id;
  update shp.automation_settings set lock_token=run_id,lock_until=now()+interval '6 minutes' where id;
  return run_id;
end $$;

create function shp.automation_finish_run(p_run_id uuid,p_error text,p_notes jsonb) returns void
language plpgsql security invoker set search_path = pg_catalog, shp as $$
begin
  perform 1 from shp.automation_settings where id for update;
  update shp.automation_runs set status=case when p_error is null then 'completed' else 'failed' end,
    finished_at=now(),notes=p_notes,error=p_error where id=p_run_id and status='running';
  update shp.automation_settings set lock_token=null,lock_until=null where id and lock_token=p_run_id;
end $$;

-- The ledger and all public records are committed in the same transaction.
-- SQL, rather than a process-local counter, enforces the UTC daily cap.
create function shp.automation_commit_item(p_run_id uuid,p_key text,p_kind text,p_payload jsonb,p_sources jsonb,p_target_id text default null)
returns uuid language plpgsql security invoker set search_path = pg_catalog, shp as $$
declare cfg shp.automation_settings; item_id uuid; issue integer; post integer; event integer; target shp.automation_targets; source_urls text[]; scope text;
begin
  select * into cfg from shp.automation_settings where id for update;
  if not cfg.enabled or cfg.lock_token is distinct from p_run_id or coalesce(cfg.lock_until <= now(),true) then raise exception 'Automation lease is no longer active'; end if;
  select id into item_id from shp.automation_items where content_key=p_key;
  if item_id is not null then return item_id; end if;
  if p_kind <> 'meeting_search' and (select count(*) from shp.automation_items where created_at >= date_trunc('day',now() at time zone 'UTC') at time zone 'UTC' and kind <> 'meeting_search') >= cfg.daily_limit then raise exception 'Daily content limit reached'; end if;
  if p_kind not in ('problem','location') then
    issue := (p_payload->>'issueId')::integer;
    if not exists(select 1 from shp.issues where id=issue and (status is null or trim(status) in ('','published')) and not illustrative) then raise exception 'A published problem is required'; end if;
  end if;
  select array_agg(distinct value->>'url') into source_urls from jsonb_array_elements(p_sources);
  if p_kind='problem' then
    select * into strict target from shp.automation_targets where id=p_target_id;
    if exists(select 1 from shp.issues i where lower(trim(i.title))=lower(trim(p_payload->>'title'))
      and i.geo_level=target.geo_level and lower(coalesce(i.country,''))=lower(target.country)
      and lower(coalesce(i.state,''))=lower(coalesce(target.state,'')) and lower(coalesce(i.city,''))=lower(coalesce(target.city,''))) then raise exception 'This problem already exists in this place'; end if;
    if cardinality(source_urls) is null or cardinality(source_urls)=0 then raise exception 'Verified sources are required'; end if;
    scope := case target.geo_level when 'city' then case when target.city='San Diego' then 'San Diego' else 'Local' end when 'state' then target.state else 'National' end;
    insert into shp.issues(slug,status,scope,site_scope,geo_level,city,state,country,title,question,category,summary,why_now,root_causes,source_urls,background_url,place_label,curation_notes,last_reviewed,metadata)
    values (p_payload->>'slug','published',scope,scope,target.geo_level,target.city,target.state,target.country,p_payload->>'title',p_payload->>'question',p_payload->>'category',p_payload->>'summary',p_payload->>'whyNow',p_payload->>'rootCauses',source_urls,source_urls[1],concat_ws(', ',target.city,target.state,target.country),'Researched and written by SHP AI. Ratings use provisional defaults.',current_date,jsonb_build_object('author','SHP AI','automation_key',p_key,'evidence',p_payload->'evidence')) returning id into issue;
  elsif p_kind='location' then
    if cardinality(source_urls) is null or cardinality(source_urls)=0 then raise exception 'Location expansion requires verified sources'; end if;
    insert into shp.automation_targets(id,geo_level,city,state,country)
    values(p_target_id,p_payload->'target'->>'geo_level',p_payload->'target'->>'city',p_payload->'target'->>'state',p_payload->'target'->>'country') on conflict(id) do nothing;
  elsif p_kind in ('chat','idea','nudge','research_update') then
    if p_kind='nudge' and exists(select 1 from shp.posts where issue_id=issue and author='SHP AI' and kind<>3 and created_at>now()-interval '24 hours') then raise exception 'AI room cooldown is active'; end if;
    if p_kind='idea' and exists(select 1 from shp.posts where issue_id=issue and author='SHP AI' and kind=3 and created_at>now()-interval '7 days') then raise exception 'AI idea cooldown is active'; end if;
    insert into shp.posts(issue_id,kind,author,body,short_title,example)
    values(issue,case when p_kind='idea' then 3 when p_kind='research_update' then 1 else 0 end,'SHP AI',p_payload->>'body',case when p_kind='idea' then p_payload->>'shortTitle' else null end,false) returning id into post;
    if p_kind='idea' then
      insert into shp.plans(post_id,stage,metric,risk,targets,sample) values(post,0,p_payload->>'metric',p_payload->>'risk',array[issue],false);
    else
      if p_payload->>'parentPostId' is not null and not exists(select 1 from shp.posts where id=(p_payload->>'parentPostId')::integer and issue_id=issue and author is distinct from 'SHP AI') then raise exception 'Reply must refer to a human post in the same room'; end if;
      insert into shp.chat_meta(post_id,type,resolved,example,place_label,parent_post_id) values(post,case when p_kind='research_update' then 'Evidence' when p_kind='nudge' then 'Action' else 'Question' end,false,false,p_payload->>'placeLabel',(p_payload->>'parentPostId')::integer);
    end if;
  elsif p_kind='meeting' then
    if not (p_payload ?& array['sourceUrl','organizerName','organizerUrl','startsAt','checkedAt']) then raise exception 'Verified event logistics are required'; end if;
    if (p_payload->>'startsAt')::timestamptz <= now() then raise exception 'Meeting is no longer upcoming'; end if;
    insert into shp.events(title,format,starts_at,issue_id,agenda,online,join_url,illustrative,source_url,organizer_name,organizer_url,source_kind,verified_at,ai_generated)
    values(p_payload->>'title',0,(p_payload->>'startsAt')::timestamptz,issue,p_payload->>'agenda',(p_payload->>'online')::boolean,p_payload->>'joinUrl',false,p_payload->>'sourceUrl',p_payload->>'organizerName',p_payload->>'organizerUrl','public',(p_payload->>'checkedAt')::timestamptz,true) returning id into event;
    if p_payload->>'latitude' is not null and p_payload->>'longitude' is not null then
      insert into shp.locations(id,label,lat,lng,kind) values('m'||event,p_payload->>'venue',(p_payload->>'latitude')::double precision,(p_payload->>'longitude')::double precision,'meeting');
    end if;
  elsif p_kind='promotion' then
    event := (p_payload->>'eventId')::integer;
    if not exists(select 1 from shp.events where id=event and issue_id=issue and starts_at>now() and not illustrative and source_url is not null and organizer_name is not null) then raise exception 'A confirmed upcoming meeting is required'; end if;
    insert into shp.posts(issue_id,kind,author,body,example) values(issue,0,'SHP AI',p_payload->>'siteBody',false) returning id into post;
    insert into shp.chat_meta(post_id,type,resolved,example) values(post,'Action',false,false);
  elsif p_kind not in ('meeting_proposal','meeting_search') then raise exception 'Unsupported content kind';
  end if;
  insert into shp.automation_items(run_id,content_key,kind,status,issue_id,event_id,post_id,target_id,payload,sources)
  values(p_run_id,p_key,p_kind,case when p_kind='meeting_proposal' then 'draft' when p_kind='meeting_search' then 'checked' else 'published' end,issue,event,post,p_target_id,p_payload,p_sources) returning id into item_id;
  if p_kind <> 'meeting_search' then update shp.automation_runs set created_count=created_count+1 where id=p_run_id; end if;
  if p_kind='promotion' and cfg.social_enabled then
    insert into shp.automation_deliveries(item_id,platform,idempotency_key,body)
    select item_id,p.value,p_key||':'||p.value,p_payload->'copy'->>p.value from unnest(cfg.platforms) as p(value);
  end if;
  return item_id;
end $$;

create function shp.automation_claim_delivery(p_id uuid,p_run_id uuid) returns boolean
language plpgsql security invoker set search_path = pg_catalog, shp as $$
declare touched integer;
begin
  perform 1 from shp.automation_settings where id and enabled and social_enabled and lock_token=p_run_id and lock_until>now() for update;
  if not found then return false; end if;
  update shp.automation_deliveries set status='sending',attempted_at=now() where id=p_id and status='queued'
    and platform in (select unnest(platforms) from shp.automation_settings where id);
  get diagnostics touched=row_count;
  return touched=1;
end $$;

create function shp.automation_confirm_meeting(p_item_id uuid,p_payload jsonb) returns integer
language plpgsql security invoker set search_path = pg_catalog, shp as $$
declare item shp.automation_items; event integer;
begin
  select * into strict item from shp.automation_items where id=p_item_id for update;
  if item.kind<>'meeting_proposal' or item.status<>'draft' then raise exception 'Proposal is no longer awaiting confirmation'; end if;
  if coalesce((p_payload->>'hostConfirmed')::boolean,false) is not true
    or coalesce(length(trim(p_payload->>'host')),0)<2 or coalesce(length(trim(p_payload->>'venue')),0)<2
    or coalesce((p_payload->>'startsAt')::timestamptz<=now(),true)
    or coalesce(p_payload->>'sourceUrl','') not like 'https://%'
    or (coalesce((p_payload->>'online')::boolean,false) and coalesce(p_payload->>'joinUrl','') not like 'https://%') then raise exception 'Confirm host consent, venue, links and a future time'; end if;
  insert into shp.events(title,format,starts_at,issue_id,agenda,online,join_url,illustrative,source_url,organizer_name,organizer_url,source_kind,verified_at,ai_generated)
  values(item.payload->>'title',1,(p_payload->>'startsAt')::timestamptz,item.issue_id,
    concat(item.payload->>'agenda',E'\n\nHost: ',p_payload->>'host',E'\nPlace: ',p_payload->>'venue',E'\nDrafted by SHP AI. Logistics confirmed by an SHP admin.'),
    (p_payload->>'online')::boolean,p_payload->>'joinUrl',false,p_payload->>'sourceUrl',p_payload->>'host',p_payload->>'sourceUrl','shp',now(),true) returning id into event;
  update shp.automation_items set status='published',event_id=event,payload=payload||jsonb_build_object('confirmed',p_payload) where id=p_item_id;
  return event;
end $$;

create function shp.automation_request_place(p_user_id uuid,p_target jsonb) returns text
language plpgsql security invoker set search_path = pg_catalog, shp as $$
declare target_key text := p_target->>'id';
begin
  -- Serialize requests from the same member so concurrent tabs cannot bypass the cap.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
  if exists(select 1 from shp.automation_place_requests where user_id=p_user_id and target_id=target_key) then return target_key; end if;
  if (select count(*) from shp.automation_place_requests where user_id=p_user_id and created_at>now()-interval '24 hours')>=10 then raise exception 'Daily coverage request limit reached'; end if;
  insert into shp.automation_targets(id,geo_level,city,state,country,requested)
    values(target_key,p_target->>'geo_level',p_target->>'city',p_target->>'state',p_target->>'country',true)
    on conflict(id) do update set requested=true;
  insert into shp.automation_place_requests(target_id,user_id) values(target_key,p_user_id) on conflict do nothing;
  return target_key;
end $$;

-- Every state, DC, and a starting set of cities. Requests can add other places.
insert into shp.automation_targets(id,geo_level,state,country)
select 'state|united states|'||lower(name)||'|','state',name,'United States'
from unnest(array['Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut','Delaware','District of Columbia','Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa','Kansas','Kentucky','Louisiana','Maine','Maryland','Massachusetts','Michigan','Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada','New Hampshire','New Jersey','New Mexico','New York','North Carolina','North Dakota','Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island','South Carolina','South Dakota','Tennessee','Texas','Utah','Vermont','Virginia','Washington','West Virginia','Wisconsin','Wyoming']) as s(name);
insert into shp.automation_targets(id,geo_level,city,state,country)
select 'city|united states|'||lower(state)||'|'||lower(city),'city',city,state,'United States'
from (values ('San Diego','California'),('Los Angeles','California'),('Las Vegas','Nevada'),('New York','New York'),('Chicago','Illinois'),('Houston','Texas'),('Phoenix','Arizona'),('Philadelphia','Pennsylvania'),('San Antonio','Texas'),('Dallas','Texas'),('Austin','Texas'),('San Jose','California'),('San Francisco','California'),('Seattle','Washington'),('Denver','Colorado'),('Boston','Massachusetts'),('Atlanta','Georgia'),('Miami','Florida'),('Detroit','Michigan'),('Minneapolis','Minnesota'),('Portland','Oregon'),('Washington','District of Columbia'),('Baltimore','Maryland'),('Nashville','Tennessee'),('New Orleans','Louisiana')) as c(city,state);

do $$ declare t text; f regprocedure; begin
  foreach t in array array['automation_settings','automation_targets','automation_place_requests','automation_runs','automation_items','automation_deliveries'] loop
    execute format('alter table shp.%I enable row level security',t);
    execute format('alter table shp.%I force row level security',t);
    execute format('revoke all on shp.%I from public,anon,authenticated',t);
    execute format('grant select,insert,update,delete on shp.%I to service_role',t);
  end loop;
  for f in select oid::regprocedure from pg_proc where pronamespace='shp'::regnamespace and proname like 'automation_%' loop
    execute format('revoke all on function %s from public,anon,authenticated',f);
    execute format('grant execute on function %s to service_role',f);
  end loop;
end $$;
notify pgrst,'reload schema';
commit;
