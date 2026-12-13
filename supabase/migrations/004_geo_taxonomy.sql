-- Four-level geography on shp.issues: city, state, country, global.
-- Same posture as 001_shp_initial.sql: shp is service_role only.
-- RLS is already enabled and forced on shp.issues, with no policies.
-- anon and authenticated keep no privileges. New columns inherit that.
-- Inference mirrors lib/geo.ts. San Diego is the city fallback only when
-- scope is San Diego or the place text names San Diego. Local rows whose
-- place_label / region_detail say Seattle, WA become Seattle, Washington.

alter table shp.issues add column if not exists geo_level text;
alter table shp.issues add column if not exists city text;
alter table shp.issues add column if not exists state text;
alter table shp.issues add column if not exists country text;

create or replace function shp._infer_geo_004(p_scope text, p_site text, p_place text, p_region text)
returns table (geo_level text, city text, state text, country text)
language plpgsql
stable
as $fn$
declare
  states jsonb := '{
    "AL":"Alabama","AK":"Alaska","AZ":"Arizona","AR":"Arkansas","CA":"California","CO":"Colorado",
    "CT":"Connecticut","DE":"Delaware","DC":"District of Columbia","FL":"Florida","GA":"Georgia",
    "HI":"Hawaii","ID":"Idaho","IL":"Illinois","IN":"Indiana","IA":"Iowa","KS":"Kansas","KY":"Kentucky",
    "LA":"Louisiana","ME":"Maine","MD":"Maryland","MA":"Massachusetts","MI":"Michigan","MN":"Minnesota",
    "MS":"Mississippi","MO":"Missouri","MT":"Montana","NE":"Nebraska","NV":"Nevada","NH":"New Hampshire",
    "NJ":"New Jersey","NM":"New Mexico","NY":"New York","NC":"North Carolina","ND":"North Dakota",
    "OH":"Ohio","OK":"Oklahoma","OR":"Oregon","PA":"Pennsylvania","RI":"Rhode Island","SC":"South Carolina",
    "SD":"South Dakota","TN":"Tennessee","TX":"Texas","UT":"Utah","VT":"Vermont","VA":"Virginia",
    "WA":"Washington","WV":"West Virginia","WI":"Wisconsin","WY":"Wyoming"
  }'::jsonb;
  level_key text;
  blob text;
  source text;
  parts text[];
  token text;
  idx int;
  parsed_city text;
  parsed_state text;
  found boolean := false;
begin
  level_key := lower(btrim(coalesce(nullif(btrim(coalesce(p_scope, '')), ''), nullif(btrim(coalesce(p_site, '')), ''), '')));
  blob := btrim(concat_ws(' ', nullif(btrim(coalesce(p_place, '')), ''), nullif(btrim(coalesce(p_region, '')), '')));

  if level_key in ('global', 'topic only') then
    geo_level := 'global'; city := null; state := null; country := null;
    return next; return;
  end if;
  if level_key = 'national' then
    geo_level := 'country'; city := null; state := null; country := 'United States';
    return next; return;
  end if;
  if level_key = 'california' then
    geo_level := 'state'; city := null; state := 'California'; country := 'United States';
    return next; return;
  end if;
  if level_key = 'san diego' then
    geo_level := 'city'; city := 'San Diego'; state := 'California'; country := 'United States';
    return next; return;
  end if;

  foreach source in array array[btrim(coalesce(p_place, '')), btrim(coalesce(p_region, ''))]
  loop
    if source is null or source = '' then continue; end if;
    parts := regexp_split_to_array(source, '\s*,\s*');
    for idx in reverse coalesce(array_length(parts, 1), 0)..1 loop
      token := regexp_replace(btrim(parts[idx]), '\s+\d{5}(-\d{4})?$', '');
      token := btrim(regexp_replace(token, '\s+', ' ', 'g'));
      parsed_state := null;
      if token ~ '^[A-Za-z]{2}$' then
        parsed_state := states ->> upper(token);
      else
        select s.value into parsed_state
        from jsonb_each_text(states) as s
        where lower(s.value) = lower(token)
        limit 1;
      end if;
      if parsed_state is not null then
        parsed_city := case when idx > 1 then btrim(parts[idx - 1]) else null end;
        found := true;
        exit;
      end if;
    end loop;
    if found then exit; end if;
    if source ~* '(^|[^[:alpha:]])seattle([^[:alpha:]]|$)' then
      parsed_city := 'Seattle';
      parsed_state := 'Washington';
      found := true;
      exit;
    end if;
  end loop;

  if found and parsed_city is not null and parsed_city <> '' then
    if blob ~* '(^|[^[:alpha:]])seattle([^[:alpha:]]|$)' then
      parsed_city := 'Seattle';
      parsed_state := 'Washington';
    end if;
    geo_level := 'city';
    city := parsed_city;
    state := parsed_state;
    country := 'United States';
    return next; return;
  end if;

  if blob ~* '(^|[^[:alpha:]])san diego([^[:alpha:]]|$)' then
    geo_level := 'city'; city := 'San Diego'; state := 'California'; country := 'United States';
    return next; return;
  end if;

  if found and parsed_state is not null then
    geo_level := 'state'; city := null; state := parsed_state; country := 'United States';
    return next; return;
  end if;

  if blob ~* '(^|[^[:alpha:]])seattle([^[:alpha:]]|$)' then
    geo_level := 'city'; city := 'Seattle'; state := 'Washington'; country := 'United States';
    return next; return;
  end if;

  geo_level := 'city'; city := null; state := null; country := null;
  return next;
end;
$fn$;

revoke all on function shp._infer_geo_004(text, text, text, text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function shp._infer_geo_004(text, text, text, text) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function shp._infer_geo_004(text, text, text, text) from authenticated';
  end if;
end
$$;
grant execute on function shp._infer_geo_004(text, text, text, text) to service_role;

update shp.issues as issue
set geo_level = geo.geo_level,
    city = geo.city,
    state = geo.state,
    country = geo.country
from shp.issues as src
cross join lateral shp._infer_geo_004(src.scope, src.site_scope, src.place_label, src.region_detail) as geo
where issue.id = src.id
  and issue.geo_level is null;

drop function shp._infer_geo_004(text, text, text, text);

update shp.issues set geo_level = 'city' where geo_level is null;

alter table shp.issues alter column geo_level set default 'city';
alter table shp.issues alter column geo_level set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'issues_geo_level_check'
      and conrelid = 'shp.issues'::regclass
  ) then
    alter table shp.issues
      add constraint issues_geo_level_check
      check (geo_level in ('city', 'state', 'country', 'global'));
  end if;
end
$$;

create index if not exists issues_geo_level_idx on shp.issues (geo_level);
create index if not exists issues_city_idx on shp.issues (city) where city is not null;
create index if not exists issues_state_idx on shp.issues (state) where state is not null;
create index if not exists issues_country_idx on shp.issues (country) where country is not null;
