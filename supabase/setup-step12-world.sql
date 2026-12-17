-- pinned setup step 12: golf courses worldwide (about 24,000). Paste all of this and press Run.
-- It downloads the list from the pinned website, so it needs a few seconds.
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

create extension if not exists http with schema extensions;
select extensions.http_set_curlopt('CURLOPT_TIMEOUT', '120');
select public.load_world_courses((select content::jsonb from extensions.http_get('https://pinned-opal-three.vercel.app/data/world-courses.json'))) as courses_added;

-- Positions and regions for the hand-picked world courses (built by tools/build_world_courses.py)
update public.courses set lat = 40.91000, lon = -72.45000, region = coalesce(region, 'New York') where id = 'national-golf-links';
update public.courses set lat = 43.19864, lon = -124.39091, region = coalesce(region, 'Oregon') where id = 'bandon-dunes';
update public.courses set lat = 43.20000, lon = -124.38000, region = coalesce(region, 'Oregon') where id = 'pacific-dunes';
update public.courses set lat = 32.61243, lon = -80.02095, region = coalesce(region, 'South Carolina') where id = 'kiawah-ocean';
update public.courses set lat = 43.84985, lon = -87.73464, region = coalesce(region, 'Wisconsin') where id = 'whistling-straits';
update public.courses set lat = 47.20658, lon = -122.57536, region = coalesce(region, 'Washington') where id = 'chambers-bay';
update public.courses set lat = 46.23479, lon = -61.30808, region = coalesce(region, 'Nova Scotia') where id = 'cabot-links';
update public.courses set lat = -41.00531, lon = 147.43417, region = coalesce(region, 'Tasmania') where id = 'barnbougle-dunes';
update public.courses set lat = -36.07000, lon = 174.55000, region = coalesce(region, 'Northland') where id = 'tara-iti';
update public.courses set lat = 36.56426, lon = -121.93944, region = coalesce(region, 'California') where id = 'pebble-beach';
update public.courses set lat = 36.57881, lon = -121.96771, region = coalesce(region, 'California') where id = 'cypress-point';
update public.courses set lat = 46.25218, lon = -61.28628, region = coalesce(region, 'Nova Scotia') where id = 'cabot-cliffs';
update public.courses set lat = -35.07390, lon = 173.92096, region = coalesce(region, 'Northland') where id = 'kauri-cliffs';
update public.courses set lat = 18.40880, lon = -68.93499, region = coalesce(region, 'La Romana') where id = 'teeth-of-the-dog';
update public.courses set lat = 33.50095, lon = -82.02285, region = coalesce(region, 'Georgia') where id = 'augusta-national';
update public.courses set lat = 40.52905, lon = -79.82497, region = coalesce(region, 'Pennsylvania') where id = 'oakmont';
update public.courses set lat = 40.00034, lon = -75.31409, region = coalesce(region, 'Pennsylvania') where id = 'merion-east';
update public.courses set lat = 40.95700, lon = -73.75700, region = coalesce(region, 'New York') where id = 'winged-foot-west';
update public.courses set lat = 34.04531, lon = -118.50221, region = coalesce(region, 'California') where id = 'riviera';
update public.courses set lat = 40.74500, lon = -73.45500, region = coalesce(region, 'New York') where id = 'bethpage-black';
update public.courses set lat = 40.13981, lon = -83.15506, region = coalesce(region, 'Ohio') where id = 'muirfield-village';
update public.courses set lat = 44.70064, lon = -86.22664, region = coalesce(region, 'Michigan') where id = 'crystal-downs';
update public.courses set lat = 41.84549, lon = -88.11621, region = coalesce(region, 'Illinois') where id = 'chicago-gc';
update public.courses set lat = 30.20255, lon = -81.39585, region = coalesce(region, 'Florida') where id = 'tpc-sawgrass';
update public.courses set lat = 36.28552, lon = -5.32989, region = coalesce(region, 'Cádiz') where id = 'valderrama';
update public.courses set lat = 43.67472, lon = -79.53056, region = coalesce(region, 'Ontario') where id = 'st-georges-toronto';
update public.courses set lat = 34.77000, lon = 135.03000, region = coalesce(region, 'Hyōgo Prefecture') where id = 'hirono';
update public.courses set lat = 39.78790, lon = -74.97168, region = coalesce(region, 'New Jersey') where id = 'pine-valley';
update public.courses set lat = 40.89677, lon = -72.43980, region = coalesce(region, 'New York') where id = 'shinnecock-hills';
update public.courses set lat = 49.14600, lon = 2.59930, region = coalesce(region, 'Oise') where id = 'morfontaine';
update public.courses set lat = -37.97135, lon = 145.03345, region = coalesce(region, 'Victoria') where id = 'royal-melbourne-west';
update public.courses set lat = -37.95931, lon = 145.08776, region = coalesce(region, 'Victoria') where id = 'kingston-heath';
update public.courses set lat = -37.91602, lon = 145.09336, region = coalesce(region, 'Victoria') where id = 'metropolitan';
update public.courses set lat = -37.96732, lon = 145.04154, region = coalesce(region, 'Victoria') where id = 'victoria-gc';
update public.courses set lat = 35.19171, lon = -79.46073, region = coalesce(region, 'North Carolina') where id = 'pinehurst-2';
update public.courses set lat = 42.03000, lon = -101.05000, region = coalesce(region, 'Nebraska') where id = 'sand-hills';
update public.courses set lat = 40.96543, lon = -72.72874, region = coalesce(region, 'New York') where id = 'friars-head';
update public.courses set lat = 27.66765, lon = -81.92943, region = coalesce(region, 'Florida') where id = 'streamsong-red';
update public.courses set lat = 36.25798, lon = -115.10630, region = coalesce(region, 'Nevada') where id = 'shadow-creek';
update public.courses set lat = 33.82193, lon = -111.90063, region = coalesce(region, 'Arizona') where id = 'desert-forest';
update public.courses set lat = 33.64015, lon = -111.91589, region = coalesce(region, 'Arizona') where id = 'tpc-scottsdale';
update public.courses set lat = 33.58799, lon = -111.69341, region = coalesce(region, 'Arizona') where id = 'we-ko-pa-saguaro';
update public.courses set lat = 33.64969, lon = -116.25894, region = coalesce(region, 'California') where id = 'pga-west-stadium';
update public.courses set lat = 25.08619, lon = 55.16483, region = coalesce(region, 'Emirate of Dubai') where id = 'emirates-majlis';
update public.courses set lat = 51.17091, lon = -115.54021, region = coalesce(region, 'Alberta') where id = 'banff-springs';
update public.courses set lat = 52.89000, lon = -118.06000, region = coalesce(region, 'Alberta') where id = 'jasper-park';
update public.courses set lat = 46.30379, lon = 7.46795, region = coalesce(region, 'Valais') where id = 'crans-sur-sierre';
update public.courses set lat = -39.65363, lon = 177.04521, region = coalesce(region, 'Hawke''s Bay') where id = 'cape-kidnappers';
update public.courses set lat = -33.99352, lon = 151.24437, region = coalesce(region, 'New South Wales') where id = 'nsw-golf-club';

select count(*) as courses_with_a_position from public.courses where lat is not null;
