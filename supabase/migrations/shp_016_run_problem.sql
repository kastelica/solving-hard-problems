-- Remember which problem an Auto item worked on, so a later run can skip it for 7 days.
-- Apply in the shp schema after shp_015_clear_review_backlog.sql. Not applied by this change.

begin;

alter table shp.run_items
  add column if not exists problem_id integer;

create index if not exists run_items_problem_recent
  on shp.run_items (problem_id, created_at)
  where action = 'worked';

notify pgrst, 'reload schema';
commit;
