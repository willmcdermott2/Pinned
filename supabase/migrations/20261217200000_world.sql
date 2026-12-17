-- pinned: golf courses worldwide (outside Great Britain and Ireland, which are already in).
-- Data (c) OpenStreetMap contributors, ODbL. Regions from Natural Earth (public domain).
-- load_world_courses() takes the list as JSON; setup step 12 fetches it from the app's own site.
create index if not exists courses_country_idx on public.courses(country);

create or replace function public.load_world_courses(doc jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into public.courses (id, name, place, country, region, lat, lon, holes, par, website, osm_url, type, verified)
  select r->>0, r->>1, r->>2, r->>3, r->>4, (r->>5)::float8, (r->>6)::float8, (r->>7)::smallint, (r->>8)::smallint,
         r->>9, r->>10, (r->>11)::public.course_type, false
  from jsonb_array_elements(doc->'rows') r
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.load_world_courses(jsonb) from public, anon, authenticated;
