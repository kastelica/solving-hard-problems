-- Clear the old review backlog. Headlines older than 14 days, and headlines
-- that already match a problem, are marked ignored. Problem edits and other
-- non-headline events are marked ignored too. Rows are not deleted.
-- Apply in the shp schema after shp_014_run_items.sql. Not applied by this change.

begin;

update shp.brain_events
set status = 'ignored',
    finished_at = now(),
    error = null,
    decision = jsonb_build_object('action', 'ignore', 'reason', 'This change is not a headline. Auto works on the problem itself.')
where status = 'pending'
  and entity_table <> 'news_articles';

update shp.brain_events as event
set status = 'ignored',
    finished_at = now(),
    error = null,
    decision = jsonb_build_object('action', 'ignore', 'reason', 'Older than 14 days, so it was not used to open a new problem.')
from shp.news_articles as article
where event.status = 'pending'
  and event.entity_table = 'news_articles'
  and event.entity_id = article.id::text
  and article.published_at < now() - interval '14 days';

with stop as (
  select unnest(array['the','and','for','with','from','that','this','are','was','were','has','have','had','not','but','its','into','over','than','then','also','about','after','before','more','most','some','any','all','can','could','would','should','will','just','their','they','them','there','here','been','being','which','what','when','where','who','how','why','our','your','you','out','off','per','via','new','news']) as word
),
articles as (
  select event.id as event_id,
    target.geo_level as source_level,
    lower(coalesce(target.city, '')) as source_city,
    lower(coalesce(target.state, '')) as source_state,
    lower(coalesce(target.country, '')) as source_country,
    (select coalesce(array_agg(distinct token), '{}')
      from unnest(regexp_split_to_array(lower(article.title || ' ' || coalesce(article.summary, '')), '[^a-z0-9]+')) as token
      where length(token) > 2 and token not in (select word from stop)
        and token <> lower(coalesce(target.city, '')) and token <> lower(coalesce(target.state, '')) and token <> lower(coalesce(target.country, ''))) as article_words
  from shp.brain_events as event
  join shp.news_articles as article on article.id::text = event.entity_id
  join shp.news_sources as source on source.id = article.source_id
  join shp.automation_targets as target on target.id = source.target_id
  where event.status = 'pending' and event.entity_table = 'news_articles'
    and article.published_at >= now() - interval '14 days'
),
problems as (
  select issue.id, issue.title,
    issue.geo_level as problem_level,
    lower(coalesce(issue.city, '')) as problem_city,
    lower(coalesce(issue.state, '')) as problem_state,
    lower(coalesce(issue.country, '')) as problem_country,
    (select coalesce(array_agg(distinct token), '{}')
      from unnest(regexp_split_to_array(lower(concat_ws(' ', issue.title, issue.question, issue.summary, issue.category)), '[^a-z0-9]+')) as token
      where length(token) > 2 and token not in (select word from stop)
        and token <> lower(coalesce(issue.city, '')) and token <> lower(coalesce(issue.state, '')) and token <> lower(coalesce(issue.country, ''))) as problem_words
  from shp.issues as issue
  where not coalesce(issue.illustrative, false)
    and coalesce(nullif(btrim(issue.status), ''), 'published') in ('published', 'draft')
),
matches as (
  select distinct on (article.event_id) article.event_id, problem.title
  from articles as article
  join problems as problem on (
    (article.source_level = 'city' and problem.problem_level = 'city' and article.source_city = problem.problem_city and (article.source_state = '' or problem.problem_state = '' or article.source_state = problem.problem_state))
    or (article.source_level = 'city' and problem.problem_level = 'state' and article.source_state <> '' and article.source_state = problem.problem_state)
    or (article.source_level = 'state' and problem.problem_level = 'state' and article.source_state <> '' and article.source_state = problem.problem_state)
    or (article.source_level = 'country' and problem.problem_level = 'country' and article.source_country <> '' and article.source_country = problem.problem_country)
    or (article.source_level = 'global' and problem.problem_level = 'global')
  )
  where cardinality(article.article_words) > 0 and cardinality(problem.problem_words) > 0
    and (2.0 * (select count(*) from unnest(article.article_words) as token where token = any(problem.problem_words))
      / (cardinality(article.article_words) + cardinality(problem.problem_words))) >= 0.34
  order by article.event_id, problem.id
)
update shp.brain_events as event
set status = 'ignored',
    finished_at = now(),
    error = null,
    decision = jsonb_build_object('action', 'ignore', 'reason', 'Already have ' || match.title || '.')
from matches as match
where event.id = match.event_id and event.status = 'pending';

create or replace function shp.brain_capture_change() returns trigger
language plpgsql security invoker set search_path=pg_catalog,shp as $$
declare record jsonb:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end; subject text; issue integer; post_author text;
begin
  if tg_table_name='posts' then
    if record->>'author'='SHP AI' or (record->>'example')::boolean then return new; end if;
    if tg_op='UPDATE' and (record->>'body') is not distinct from (to_jsonb(old)->>'body') then return new; end if;
    issue:=(record->>'issue_id')::integer;
  elsif tg_table_name='issues' then
    if tg_op='UPDATE' then return new; end if;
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
  on conflict(entity_table,entity_id) where status='pending' do update set last_seen_at=now(),event_type=excluded.event_type,issue_id=coalesce(excluded.issue_id,shp.brain_events.issue_id);
  return new;
end $$;

notify pgrst, 'reload schema';
commit;
