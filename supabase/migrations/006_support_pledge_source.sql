-- Pledge-page emails use a distinct source from the newsletter popup.
-- 005 only allowed popup, fab, and support.

do $$
declare
  cons name;
begin
  for cons in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'shp'
      and rel.relname = 'subscribers'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%source in%'
  loop
    execute format('alter table shp.subscribers drop constraint %I', cons);
  end loop;
end
$$;

alter table shp.subscribers
  add constraint subscribers_source_check
  check (source in ('popup', 'fab', 'support', 'support-pledge'));
