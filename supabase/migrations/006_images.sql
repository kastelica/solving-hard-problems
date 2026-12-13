-- Image license, source page, and provider for problems, plus the same
-- photo fields on posts (ideas and discussion) and events (meetings).
-- shp.issues already has image_url, image_alt, and image_credit (003).
-- Additive nullable columns only. The shp schema stays service_role only:
-- RLS is already enabled and forced, with no policies. This file does not
-- touch public or any other schema, and it does not add policies or grants.

alter table shp.issues add column if not exists image_license text;
alter table shp.issues add column if not exists image_source_url text;
alter table shp.issues add column if not exists image_provider text;

alter table shp.posts add column if not exists image_url text;
alter table shp.posts add column if not exists image_alt text;
alter table shp.posts add column if not exists image_credit text;
alter table shp.posts add column if not exists image_license text;
alter table shp.posts add column if not exists image_source_url text;
alter table shp.posts add column if not exists image_provider text;

alter table shp.events add column if not exists image_url text;
alter table shp.events add column if not exists image_alt text;
alter table shp.events add column if not exists image_credit text;
alter table shp.events add column if not exists image_license text;
alter table shp.events add column if not exists image_source_url text;
alter table shp.events add column if not exists image_provider text;
