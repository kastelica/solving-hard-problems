-- Problem photography and featured curation on shp.issues.
-- Same posture as 001_shp_initial.sql: the shp schema is service_role only.
-- RLS is already enabled and forced on shp.issues, with no policies.
-- anon and authenticated keep no privileges. New columns inherit that.

alter table shp.issues add column if not exists image_url text;
alter table shp.issues add column if not exists image_alt text;
alter table shp.issues add column if not exists image_credit text;
alter table shp.issues add column if not exists featured boolean;
alter table shp.issues add column if not exists featured_rank integer;

update shp.issues set featured = false where featured is null;

alter table shp.issues alter column featured set default false;
alter table shp.issues alter column featured set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'issues_featured_rank_check'
      and conrelid = 'shp.issues'::regclass
  ) then
    alter table shp.issues
      add constraint issues_featured_rank_check
      check (featured_rank is null or featured_rank between 1 and 6);
  end if;
end
$$;

create index if not exists issues_featured_idx
  on shp.issues (featured, featured_rank)
  where featured = true;
