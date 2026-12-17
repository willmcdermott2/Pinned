-- pinned: paste this whole file into Supabase → SQL Editor → New query, then press Run.

-- ===== supabase/migrations/20261217100000_init.sql =====
-- pinned: core schema
-- Accounts come from Supabase Auth (auth.users). Everything else lives in public,
-- protected by row-level security so people can only change their own data.

create extension if not exists pgcrypto;

-- ---------- types ----------
create type public.course_type as enum
  ('Links','Parkland','Heathland','Sandbelt','Sand hills','Clifftop','Desert','Mountain','Other');
create type public.pin_band as enum ('loved','fine','disliked');
create type public.photo_visibility as enum ('public','friends','private');
create type public.friend_status as enum ('pending','accepted');

-- ---------- helpers ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

-- ---------- courses ----------
-- Catalogue courses are seeded by us (is_custom = false). Golfers can add a missing
-- course (is_custom = true). Only the service role (us) sets booking links or verifies.
create table public.courses (
  id          text primary key check (id ~ '^[a-z0-9-]{2,80}$'),
  name        text not null check (char_length(name) between 2 and 120),
  place       text check (char_length(place) <= 120),
  country     text check (char_length(country) <= 60),
  type        public.course_type not null default 'Other',
  is_custom   boolean not null default false,
  verified    boolean not null default false,
  created_by  uuid references auth.users(id) on delete set null,
  booking_url text check (booking_url is null or booking_url ~ '^https://'),
  created_at  timestamptz not null default now()
);
create index courses_type_idx on public.courses(type);
create index courses_name_idx on public.courses(lower(name));

-- ---------- profiles ----------
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  username     text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text check (char_length(display_name) <= 60),
  bio          text check (char_length(bio) <= 280),
  avatar_path  text check (char_length(avatar_path) <= 300),
  home_course  text references public.courses(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- A profile is created for every new account. The app may pass a wanted username
-- in sign-up metadata; if it is missing, invalid or taken we generate one.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  wanted text := lower(coalesce(new.raw_user_meta_data->>'username', ''));
  uname  text;
begin
  if wanted ~ '^[a-z0-9_]{3,20}$' and not exists (select 1 from public.profiles where username = wanted) then
    uname := wanted;
  else
    loop
      uname := 'golfer_' || substr(md5(random()::text), 1, 8);
      exit when not exists (select 1 from public.profiles where username = uname);
    end loop;
  end if;
  insert into public.profiles (id, username, display_name)
  values (new.id, uname, left(nullif(new.raw_user_meta_data->>'display_name', ''), 60));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- pins (a golfer's ordered list) ----------
-- Each pin sits in a band (loved / fine / disliked) at a position, 0 = best in that band.
-- Positions stay contiguous because writes go through pin_course() and unpin_course().
create table public.pins (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id  text not null references public.courses(id) on delete cascade,
  band       public.pin_band not null,
  position   integer not null check (position >= 0),
  played_on  date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, course_id),
  constraint pins_slot_unique unique (user_id, band, position) deferrable initially deferred
);
create index pins_course_idx on public.pins(course_id);
create trigger pins_touch before update on public.pins
  for each row execute function public.touch_updated_at();

-- ---------- reviews ----------
create table public.reviews (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id  text not null references public.courses(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 4000),
  is_public  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, course_id)
);
create index reviews_course_idx on public.reviews(course_id);
create trigger reviews_touch before update on public.reviews
  for each row execute function public.touch_updated_at();

-- ---------- friendships ----------
create table public.friendships (
  requester  uuid not null references auth.users(id) on delete cascade,
  addressee  uuid not null references auth.users(id) on delete cascade,
  status     public.friend_status not null default 'pending',
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);
create index friendships_addressee_idx on public.friendships(addressee);

create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.friendships
    where status = 'accepted'
      and ((requester = a and addressee = b) or (requester = b and addressee = a)))
$$;

-- ---------- photos ----------
-- The image file lives in the course-photos storage bucket at <user id>/<file>.
create table public.photos (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id    text not null references public.courses(id) on delete cascade,
  storage_path text not null unique check (char_length(storage_path) <= 300),
  caption      text check (char_length(caption) <= 200),
  visibility   public.photo_visibility not null default 'public',
  created_at   timestamptz not null default now(),
  check (split_part(storage_path, '/', 1) = user_id::text)
);
create index photos_course_idx on public.photos(course_id);
create index photos_user_idx on public.photos(user_id);

create or replace function public.can_see_photo(owner uuid, vis public.photo_visibility) returns boolean
language sql stable as $$
  select vis = 'public'
      or owner = auth.uid()
      or (vis = 'friends' and auth.uid() is not null and public.are_friends(owner, auth.uid()))
$$;

-- ---------- booking clicks (for club billing / commission) ----------
create table public.booking_clicks (
  id         bigint generated always as identity primary key,
  course_id  text not null references public.courses(id) on delete cascade,
  user_id    uuid default auth.uid() references auth.users(id) on delete set null,
  clicked_at timestamptz not null default now()
);
create index booking_clicks_course_idx on public.booking_clicks(course_id, clicked_at);

-- ---------- pin writes ----------
create or replace function public.unpin_course(p_course text) returns void
language plpgsql security invoker set search_path = public as $$
declare me uuid := auth.uid(); old public.pins;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  delete from public.pins where user_id = me and course_id = p_course returning * into old;
  if found then
    update public.pins set position = position - 1
     where user_id = me and band = old.band and position > old.position;
  end if;
end $$;

-- Puts a course at p_position in p_band (0 = top). Re-pinning a course moves it.
create or replace function public.pin_course(
  p_course text, p_band public.pin_band, p_position integer, p_played_on date default null)
returns void
language plpgsql security invoker set search_path = public as $$
declare me uuid := auth.uid(); n integer; keep_played date;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select played_on into keep_played from public.pins where user_id = me and course_id = p_course;
  perform public.unpin_course(p_course);
  select count(*) into n from public.pins where user_id = me and band = p_band;
  if p_position is null or p_position < 0 or p_position > n then
    raise exception 'position must be between 0 and %', n using errcode = '22023';
  end if;
  update public.pins set position = position + 1
   where user_id = me and band = p_band and position >= p_position;
  insert into public.pins (user_id, course_id, band, position, played_on)
  values (me, p_course, p_band, p_position, coalesce(p_played_on, keep_played));
end $$;

-- ---------- scores ----------
-- Same rule as the prototype: loved 6.8-10, fine 4-6.8, disliked 0-4. The top of a
-- band gets its ceiling, a lone course gets the band's middle.
create or replace view public.pin_scores with (security_invoker = true) as
with b as (
  select p.*,
    row_number() over (partition by p.user_id, p.band order by p.position) - 1 as i,
    count(*)     over (partition by p.user_id, p.band) as n,
    case p.band when 'loved' then 6.8 when 'fine' then 4.0 else 0.0 end as lo,
    case p.band when 'loved' then 10.0 when 'fine' then 6.8 else 4.0 end as hi,
    case p.band when 'loved' then 0 when 'fine' then 1 else 2 end as band_order
  from public.pins p
)
select user_id, course_id, band, position, played_on, updated_at,
  round((case when n = 1 then (lo + hi) / 2 else hi - (hi - lo) * i / n end)::numeric, 2) as score,
  row_number() over (partition by user_id order by band_order, position) as rank
from b;

-- World ranking: mean score pulled toward the overall mean (weight 2 golfers), so a
-- course needs several golfers before it can top the list.
create or replace view public.world_rankings with (security_invoker = true) as
with s as (select course_id, avg(score) as mean, count(*) as golfers from public.pin_scores group by course_id),
     g as (select coalesce(avg(score), 6) as c from public.pin_scores)
select s.course_id, c.name, c.place, c.country, c.type,
  round(((s.mean * s.golfers + 2 * g.c) / (s.golfers + 2))::numeric, 2) as score,
  round(s.mean::numeric, 2) as mean_score,
  s.golfers,
  rank() over (order by (s.mean * s.golfers + 2 * g.c) / (s.golfers + 2) desc) as world_rank
from s cross join g join public.courses c on c.id = s.course_id;

-- Booking click totals, readable only by the service role (see grants below).
create or replace view public.booking_click_totals as
select course_id, date_trunc('month', clicked_at) as month, count(*) as clicks
from public.booking_clicks group by 1, 2;

-- ---------- row-level security ----------
alter table public.courses        enable row level security;
alter table public.profiles       enable row level security;
alter table public.pins           enable row level security;
alter table public.reviews        enable row level security;
alter table public.friendships    enable row level security;
alter table public.photos         enable row level security;
alter table public.booking_clicks enable row level security;

-- courses: anyone reads; signed-in golfers add custom courses only
create policy courses_read on public.courses for select using (true);
create policy courses_add_custom on public.courses for insert to authenticated
  with check (is_custom and not verified and created_by = auth.uid() and booking_url is null);

-- profiles: anyone reads; you edit only yours (rows are created by the sign-up trigger)
create policy profiles_read on public.profiles for select using (true);
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- pins: public (they feed the world ranking); you write only yours
create policy pins_read on public.pins for select using (true);
create policy pins_insert_own on public.pins for insert to authenticated with check (user_id = auth.uid());
create policy pins_update_own on public.pins for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy pins_delete_own on public.pins for delete to authenticated using (user_id = auth.uid());

-- reviews: public ones for everyone, private ones only for the author
create policy reviews_read on public.reviews for select using (is_public or user_id = auth.uid());
create policy reviews_insert_own on public.reviews for insert to authenticated with check (user_id = auth.uid());
create policy reviews_update_own on public.reviews for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reviews_delete_own on public.reviews for delete to authenticated using (user_id = auth.uid());

-- friendships: the two people involved see it; you send requests; the other person accepts
create policy friends_read on public.friendships for select to authenticated
  using (auth.uid() in (requester, addressee));
create policy friends_request on public.friendships for insert to authenticated
  with check (requester = auth.uid() and status = 'pending');
create policy friends_accept on public.friendships for update to authenticated
  using (addressee = auth.uid()) with check (addressee = auth.uid() and status = 'accepted');
create policy friends_remove on public.friendships for delete to authenticated
  using (auth.uid() in (requester, addressee));

-- photos: public, friends-only or private
create policy photos_read on public.photos for select using (public.can_see_photo(user_id, visibility));
create policy photos_insert_own on public.photos for insert to authenticated with check (user_id = auth.uid());
create policy photos_update_own on public.photos for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy photos_delete_own on public.photos for delete to authenticated using (user_id = auth.uid());

-- booking clicks: anyone can log a click (as themselves or anonymously); nobody reads via the API
create policy clicks_log on public.booking_clicks for insert
  with check (user_id is null or user_id = auth.uid());

-- ---------- grants ----------
-- Column-level guard: golfers can't change who owns a row or a course's booking link.
revoke update on public.profiles from anon, authenticated;
grant update (username, display_name, bio, avatar_path, home_course) on public.profiles to authenticated;
revoke update, delete on public.courses from anon, authenticated;
revoke update on public.photos from anon, authenticated;
grant update (caption, visibility) on public.photos to authenticated;
revoke select on public.booking_clicks from anon, authenticated;
revoke all on public.booking_click_totals from anon, authenticated;
revoke execute on function public.pin_course(text, public.pin_band, integer, date) from public, anon;
revoke execute on function public.unpin_course(text) from public, anon;
grant execute on function public.pin_course(text, public.pin_band, integer, date) to authenticated;
grant execute on function public.unpin_course(text) to authenticated;

-- ===== supabase/migrations/20261217100100_storage.sql =====
-- pinned: photo storage
-- Private bucket; files live at <user id>/<file name>. Who can view a file follows the
-- matching photos row (public, friends-only or private).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('course-photos', 'course-photos', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do nothing;

create policy "photos: upload into own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'course-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "photos: view if the photo is visible" on storage.objects for select
  using (bucket_id = 'course-photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.photos p
               where p.storage_path = storage.objects.name
                 and public.can_see_photo(p.user_id, p.visibility))));

create policy "photos: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'course-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== supabase/migrations/20261217110000_grants.sql =====
-- pinned: explicit API grants
-- Newer Supabase projects don't give the API roles access to new tables
-- automatically, so we grant exactly what the app needs. Row-level security
-- policies then decide which rows each person can touch.
grant usage on schema public to anon, authenticated;

grant select on public.courses, public.profiles, public.pins, public.reviews, public.photos,
               public.pin_scores, public.world_rankings to anon, authenticated;

grant insert (id, name, place, country, type, is_custom, verified, created_by) on public.courses to authenticated;
grant update (username, display_name, bio, avatar_path, home_course) on public.profiles to authenticated;
grant insert, update, delete on public.pins, public.reviews to authenticated;
grant select, insert, update, delete on public.friendships to authenticated;
grant insert, delete on public.photos to authenticated;
grant update (caption, visibility) on public.photos to authenticated;
grant insert (course_id, user_id) on public.booking_clicks to anon, authenticated;

grant execute on function public.pin_course(text, public.pin_band, integer, date) to authenticated;
grant execute on function public.unpin_course(text) to authenticated;
grant execute on function public.are_friends(uuid, uuid) to anon, authenticated;
grant execute on function public.can_see_photo(uuid, public.photo_visibility) to anon, authenticated;

-- ===== supabase/migrations/20261217113000_top100_imdb.sql =====
-- pinned: "Top 100, decided by you" using an IMDb-style weighted rating
--
--   weighted = (v / (v + m)) * R + (m / (v + m)) * C
--     R = the course's average score, v = golfers who pinned it,
--     m = minimum golfers to qualify, C = average score across every pin.
--
-- Only courses with at least m golfers appear. The app shows "Coming soon"
-- until launch_courses courses qualify. Both numbers live in ranking_config
-- and can be changed in the Supabase table editor without code changes.

create table public.ranking_config (
  id             boolean primary key default true check (id),
  min_golfers    integer not null default 10 check (min_golfers >= 1),
  launch_courses integer not null default 100 check (launch_courses >= 1)
);
insert into public.ranking_config default values;
alter table public.ranking_config enable row level security;
create policy ranking_config_read on public.ranking_config for select using (true);

drop view if exists public.world_rankings;
create view public.world_rankings with (security_invoker = true) as
with cfg as (select min_golfers as m from public.ranking_config),
     s   as (select course_id, avg(score) as r, count(*) as v from public.pin_scores group by course_id),
     g   as (select coalesce(avg(score), 6) as c from public.pin_scores),
     w   as (select s.course_id, s.r, s.v, (s.v::numeric / (s.v + cfg.m)) * s.r + (cfg.m::numeric / (s.v + cfg.m)) * g.c as wr
             from s cross join g cross join cfg where s.v >= cfg.m)
select w.course_id, c.name, c.place, c.country, c.type,
  round(w.wr::numeric, 2) as score,
  round(w.r::numeric, 2) as mean_score,
  w.v as golfers,
  rank() over (order by w.wr desc) as world_rank
from w join public.courses c on c.id = w.course_id;

-- Progress toward launch, for the "Coming soon" screen.
create view public.ranking_progress with (security_invoker = true) as
select
  (select count(distinct user_id) from public.pins) as golfers,
  (select count(*) from public.pins) as pins,
  (select count(*) from public.world_rankings) as qualifying_courses,
  cfg.min_golfers,
  cfg.launch_courses
from public.ranking_config cfg;

grant select on public.ranking_config, public.world_rankings, public.ranking_progress to anon, authenticated;

-- ===== supabase/seed.sql =====
-- pinned: catalogue of well-known courses (re-runnable)
insert into public.courses (id, name, place, country, type, verified) values
  ('st-andrews-old', 'Old Course, St Andrews', 'St Andrews', 'Scotland', 'Links', true),
  ('royal-county-down', 'Royal County Down (Championship)', 'Newcastle', 'Northern Ireland', 'Links', true),
  ('royal-portrush', 'Royal Portrush (Dunluce)', 'Portrush', 'Northern Ireland', 'Links', true),
  ('muirfield', 'Muirfield', 'Gullane', 'Scotland', 'Links', true),
  ('carnoustie', 'Carnoustie (Championship)', 'Carnoustie', 'Scotland', 'Links', true),
  ('royal-dornoch', 'Royal Dornoch (Championship)', 'Dornoch', 'Scotland', 'Links', true),
  ('turnberry-ailsa', 'Turnberry (Ailsa)', 'Turnberry', 'Scotland', 'Links', true),
  ('royal-troon', 'Royal Troon (Old)', 'Troon', 'Scotland', 'Links', true),
  ('prestwick', 'Prestwick', 'Prestwick', 'Scotland', 'Links', true),
  ('north-berwick', 'North Berwick (West Links)', 'North Berwick', 'Scotland', 'Links', true),
  ('kingsbarns', 'Kingsbarns Golf Links', 'Kingsbarns', 'Scotland', 'Links', true),
  ('cruden-bay', 'Cruden Bay', 'Cruden Bay', 'Scotland', 'Links', true),
  ('royal-aberdeen', 'Royal Aberdeen (Balgownie)', 'Aberdeen', 'Scotland', 'Links', true),
  ('machrihanish', 'Machrihanish', 'Kintyre', 'Scotland', 'Links', true),
  ('royal-birkdale', 'Royal Birkdale', 'Southport', 'England', 'Links', true),
  ('royal-st-georges', 'Royal St George''s', 'Sandwich', 'England', 'Links', true),
  ('royal-lytham', 'Royal Lytham & St Annes', 'Lytham St Annes', 'England', 'Links', true),
  ('royal-liverpool', 'Royal Liverpool', 'Hoylake', 'England', 'Links', true),
  ('ballybunion-old', 'Ballybunion (Old)', 'Ballybunion', 'Ireland', 'Links', true),
  ('lahinch-old', 'Lahinch (Old)', 'Lahinch', 'Ireland', 'Links', true),
  ('portmarnock', 'Portmarnock', 'Dublin', 'Ireland', 'Links', true),
  ('european-club', 'The European Club', 'Brittas Bay', 'Ireland', 'Links', true),
  ('national-golf-links', 'National Golf Links of America', 'Southampton, New York', 'USA', 'Links', true),
  ('bandon-dunes', 'Bandon Dunes', 'Bandon, Oregon', 'USA', 'Links', true),
  ('pacific-dunes', 'Pacific Dunes', 'Bandon, Oregon', 'USA', 'Links', true),
  ('kiawah-ocean', 'Kiawah Island (Ocean Course)', 'Kiawah Island, South Carolina', 'USA', 'Links', true),
  ('whistling-straits', 'Whistling Straits (Straits)', 'Kohler, Wisconsin', 'USA', 'Links', true),
  ('chambers-bay', 'Chambers Bay', 'University Place, Washington', 'USA', 'Links', true),
  ('cabot-links', 'Cabot Links', 'Inverness, Nova Scotia', 'Canada', 'Links', true),
  ('barnbougle-dunes', 'Barnbougle Dunes', 'Bridport, Tasmania', 'Australia', 'Links', true),
  ('tara-iti', 'Tara Iti', 'Mangawhai', 'New Zealand', 'Links', true),
  ('pebble-beach', 'Pebble Beach Golf Links', 'Pebble Beach, California', 'USA', 'Clifftop', true),
  ('cypress-point', 'Cypress Point', 'Pebble Beach, California', 'USA', 'Clifftop', true),
  ('cabot-cliffs', 'Cabot Cliffs', 'Inverness, Nova Scotia', 'Canada', 'Clifftop', true),
  ('cape-kidnappers', 'Cape Kidnappers', 'Hawke''s Bay', 'New Zealand', 'Clifftop', true),
  ('kauri-cliffs', 'Kauri Cliffs', 'Matauri Bay', 'New Zealand', 'Clifftop', true),
  ('old-head', 'Old Head Golf Links', 'Kinsale', 'Ireland', 'Clifftop', true),
  ('teeth-of-the-dog', 'Casa de Campo (Teeth of the Dog)', 'La Romana', 'Dominican Republic', 'Clifftop', true),
  ('nsw-golf-club', 'New South Wales Golf Club', 'La Perouse, Sydney', 'Australia', 'Clifftop', true),
  ('augusta-national', 'Augusta National', 'Augusta, Georgia', 'USA', 'Parkland', true),
  ('oakmont', 'Oakmont Country Club', 'Oakmont, Pennsylvania', 'USA', 'Parkland', true),
  ('merion-east', 'Merion (East)', 'Ardmore, Pennsylvania', 'USA', 'Parkland', true),
  ('winged-foot-west', 'Winged Foot (West)', 'Mamaroneck, New York', 'USA', 'Parkland', true),
  ('riviera', 'Riviera Country Club', 'Pacific Palisades, California', 'USA', 'Parkland', true),
  ('bethpage-black', 'Bethpage (Black)', 'Farmingdale, New York', 'USA', 'Parkland', true),
  ('muirfield-village', 'Muirfield Village', 'Dublin, Ohio', 'USA', 'Parkland', true),
  ('crystal-downs', 'Crystal Downs', 'Frankfort, Michigan', 'USA', 'Parkland', true),
  ('chicago-gc', 'Chicago Golf Club', 'Wheaton, Illinois', 'USA', 'Parkland', true),
  ('tpc-sawgrass', 'TPC Sawgrass (Stadium)', 'Ponte Vedra Beach, Florida', 'USA', 'Parkland', true),
  ('valderrama', 'Real Club Valderrama', 'Sotogrande', 'Spain', 'Parkland', true),
  ('adare-manor', 'Adare Manor', 'Adare', 'Ireland', 'Parkland', true),
  ('st-georges-toronto', 'St George''s Golf & Country Club', 'Toronto', 'Canada', 'Parkland', true),
  ('hirono', 'Hirono Golf Club', 'Kobe', 'Japan', 'Parkland', true),
  ('pine-valley', 'Pine Valley', 'Pine Valley, New Jersey', 'USA', 'Heathland', true),
  ('shinnecock-hills', 'Shinnecock Hills', 'Southampton, New York', 'USA', 'Heathland', true),
  ('sunningdale-old', 'Sunningdale (Old)', 'Sunningdale', 'England', 'Heathland', true),
  ('swinley-forest', 'Swinley Forest', 'Ascot', 'England', 'Heathland', true),
  ('walton-heath-old', 'Walton Heath (Old)', 'Walton-on-the-Hill', 'England', 'Heathland', true),
  ('woodhall-spa', 'Woodhall Spa (Hotchkin)', 'Woodhall Spa', 'England', 'Heathland', true),
  ('ganton', 'Ganton', 'Ganton', 'England', 'Heathland', true),
  ('berkshire-red', 'The Berkshire (Red)', 'Ascot', 'England', 'Heathland', true),
  ('wentworth-west', 'Wentworth (West)', 'Virginia Water', 'England', 'Heathland', true),
  ('morfontaine', 'Morfontaine', 'Mortefontaine', 'France', 'Heathland', true),
  ('gleneagles-kings', 'Gleneagles (King''s)', 'Auchterarder', 'Scotland', 'Heathland', true),
  ('royal-melbourne-west', 'Royal Melbourne (West)', 'Black Rock, Melbourne', 'Australia', 'Sandbelt', true),
  ('kingston-heath', 'Kingston Heath', 'Cheltenham, Melbourne', 'Australia', 'Sandbelt', true),
  ('metropolitan', 'Metropolitan Golf Club', 'Oakleigh South, Melbourne', 'Australia', 'Sandbelt', true),
  ('victoria-gc', 'Victoria Golf Club', 'Cheltenham, Melbourne', 'Australia', 'Sandbelt', true),
  ('pinehurst-2', 'Pinehurst (No. 2)', 'Pinehurst, North Carolina', 'USA', 'Sand hills', true),
  ('sand-hills', 'Sand Hills Golf Club', 'Mullen, Nebraska', 'USA', 'Sand hills', true),
  ('friars-head', 'Friar''s Head', 'Baiting Hollow, New York', 'USA', 'Sand hills', true),
  ('streamsong-red', 'Streamsong (Red)', 'Bowling Green, Florida', 'USA', 'Sand hills', true),
  ('shadow-creek', 'Shadow Creek', 'North Las Vegas, Nevada', 'USA', 'Desert', true),
  ('desert-forest', 'Desert Forest', 'Carefree, Arizona', 'USA', 'Desert', true),
  ('tpc-scottsdale', 'TPC Scottsdale (Stadium)', 'Scottsdale, Arizona', 'USA', 'Desert', true),
  ('we-ko-pa-saguaro', 'We-Ko-Pa (Saguaro)', 'Fort McDowell, Arizona', 'USA', 'Desert', true),
  ('pga-west-stadium', 'PGA West (Stadium)', 'La Quinta, California', 'USA', 'Desert', true),
  ('emirates-majlis', 'Emirates Golf Club (Majlis)', 'Dubai', 'UAE', 'Desert', true),
  ('banff-springs', 'Fairmont Banff Springs', 'Banff, Alberta', 'Canada', 'Mountain', true),
  ('jasper-park', 'Fairmont Jasper Park Lodge', 'Jasper, Alberta', 'Canada', 'Mountain', true),
  ('crans-sur-sierre', 'Crans-sur-Sierre (Ballesteros)', 'Crans-Montana', 'Switzerland', 'Mountain', true)
on conflict (id) do update set name = excluded.name, place = excluded.place,
  country = excluded.country, type = excluded.type, verified = true;

