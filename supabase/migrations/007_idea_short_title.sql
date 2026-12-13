-- Optional short headline for ideas. Ideas are rows in shp.posts (kind 3);
-- there is no separate ideas table. Nullable so existing posts stay valid
-- and the app can keep reading and writing before this file is applied.
-- shp stays service_role only: RLS is already enabled and forced, with no
-- policies. This file does not touch public, grants, or policies.

alter table shp.posts add column if not exists short_title text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'posts_short_title_len'
      and conrelid = 'shp.posts'::regclass
  ) then
    alter table shp.posts
      add constraint posts_short_title_len
      check (short_title is null or char_length(short_title) <= 80);
  end if;
end $$;
