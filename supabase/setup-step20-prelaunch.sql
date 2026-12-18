-- pinned: pre-launch changes. Safe to run more than once.
--  * Whether a course is open to visitors (public / resort / semi-private / private)
--  * Moorland and Woodland course types
--  * Course types that came from the course data are locked; golfers only vote on unknown ones
--  * What other golfers call a course (suggested type)
--  * Scores top out at 9.8 unless the course is the world's No 1
--  * Visitors' green fees, by season and rate (filled in club by club)
--  * Comments on photos
--  * Stars for golfers who have played 50+ / all of the Top 100
--  * Weekly snapshots of the Top 100, for a future "biggest movers" feed

-- ---------- 1. new course types ----------
alter type public.course_type add value if not exists 'Moorland' before 'Other';
alter type public.course_type add value if not exists 'Woodland' before 'Other';

-- ---------- 2. locked course types ----------
-- A course's type is locked when it came from the course data (or we checked it by hand).
-- Golfers can still tag the rest; their most common answer is shown as the suggestion.
alter table public.courses add column if not exists type_locked boolean not null default false;
update public.courses c set type_locked = true
 where not c.type_locked and not c.is_custom and (c.verified or (c.type <> 'Other'
   and not exists (select 1 from public.course_type_votes v where v.course_id = c.id)));

-- Courses imported later follow the same rule.
create or replace function public.lock_known_type() returns trigger language plpgsql as $$
begin
  if not new.is_custom and (new.verified or new.type <> 'Other') then new.type_locked := true; end if;
  return new;
end $$;
drop trigger if exists courses_lock_known_type on public.courses;
create trigger courses_lock_known_type before insert on public.courses for each row execute function public.lock_known_type();

create or replace function public.vote_course_type(p_course text, p_type public.course_type) returns public.course_type
language plpgsql security definer set search_path = public as $$
declare winner public.course_type;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if exists (select 1 from public.courses where id = p_course and (verified or type_locked)) then
    return (select type from public.courses where id = p_course);
  end if;
  insert into public.course_type_votes(user_id, course_id, type) values (auth.uid(), p_course, p_type)
  on conflict (user_id, course_id) do update set type = excluded.type, voted_at = now();
  select type into winner from public.course_type_votes where course_id = p_course
   group by type order by count(*) desc, max(voted_at) desc limit 1;
  update public.courses set type = winner where id = p_course and not verified and not type_locked and type <> winner;
  return (select type from public.courses where id = p_course);
end $$;
revoke execute on function public.vote_course_type(text, public.course_type) from public, anon;
grant execute on function public.vote_course_type(text, public.course_type) to authenticated;

-- How golfers have tagged a course: one row per type, most votes first. Counts only.
create or replace function public.course_type_tally(p_course text)
returns table (type public.course_type, votes integer)
language sql stable security definer set search_path = public as $$
  select type, count(*)::int from public.course_type_votes where course_id = p_course
  group by type order by count(*) desc, max(voted_at) desc
$$;
revoke execute on function public.course_type_tally(text) from public;
grant execute on function public.course_type_tally(text) to anon, authenticated;

-- ---------- 2b. open to visitors ----------
-- Whether a visitor can get a game (not whether it's a members' club). Filled in by us from club
-- websites, like green fees; golfers can't change it. Null = not known yet, and the app shows nothing.
--   public: anyone can book · resort: resort guests (often visitors too)
--   semi-private: a members' club that takes visitors at set times · private: with or through a member only
alter table public.courses add column if not exists access text check (access in ('public','resort','semi-private','private'));

-- ---------- 3. scores top out at 9.8 ----------
-- A perfect 10 is kept for the world's No 1 (set in ranking_config, editable in the table editor).
alter table public.ranking_config add column if not exists world_number_one text default 'pine-valley';

create or replace view public.pin_scores with (security_invoker = true) as
with b as (
  select p.*,
    row_number() over (partition by p.user_id, p.band order by p.position) - 1 as i,
    count(*)     over (partition by p.user_id, p.band) as n,
    case p.band when 'loved' then 6.8 when 'fine' then 4.0 else 0.0 end as lo,
    case p.band when 'loved' then 9.8 when 'fine' then 6.8 else 4.0 end as hi,
    case p.band when 'loved' then 0 when 'fine' then 1 else 2 end as band_order
  from public.pins p
)
select user_id, course_id, band, position, played_on, updated_at,
  round((case
    when band = 'loved' and i = 0 and course_id = (select world_number_one from public.ranking_config limit 1) then 10.0
    when n = 1 then (lo + hi) / 2
    else hi - (hi - lo) * i / n end)::numeric, 2) as score,
  row_number() over (partition by user_id order by band_order, position) as rank
from b;

-- ---------- 4. visitors' green fees ----------
-- One row per published rate: the season it applies to (month/day range, wrapping over
-- New Year is fine), which days, and the kind of rate. Filled in by us from club websites.
create table if not exists public.course_fees (
  id          bigint generated always as identity primary key,
  course_id   text not null references public.courses(id) on delete cascade,
  label       text not null default 'Visitor',            -- e.g. 'Summer weekday', 'Twilight'
  kind        text not null default 'standard' check (kind in ('standard','twilight','early','winter')),
  from_md     text not null default '01-01' check (from_md ~ '^\d\d-\d\d$'),
  to_md       text not null default '12-31' check (to_md ~ '^\d\d-\d\d$'),
  days        text not null default 'all' check (days in ('all','weekday','weekend')),
  amount      numeric(8,2) not null check (amount >= 0),
  currency    text not null default 'GBP',
  year        integer,                                    -- the season the rate was published for
  source_url  text,
  checked_on  date not null default current_date
);
create index if not exists course_fees_course on public.course_fees(course_id);
alter table public.course_fees enable row level security;
drop policy if exists course_fees_read on public.course_fees;
create policy course_fees_read on public.course_fees for select using (true);
grant select on public.course_fees to anon, authenticated;

-- The visitor rates that applied on a given day, cheapest kind last.
create or replace function public.visitor_fees_on(p_course text, p_day date)
returns table (id bigint, label text, kind text, amount numeric, currency text, source_url text, checked_on date)
language sql stable set search_path = public as $$
  with d as (select to_char(p_day, 'MM-DD') as md, extract(isodow from p_day) >= 6 as weekend)
  select f.id, f.label, f.kind, f.amount, f.currency, f.source_url, f.checked_on
  from public.course_fees f cross join d
  where f.course_id = p_course
    and (case when f.from_md <= f.to_md then d.md between f.from_md and f.to_md else d.md >= f.from_md or d.md <= f.to_md end)
    and (f.days = 'all' or (f.days = 'weekend') = d.weekend)
  order by (f.kind = 'standard') desc, f.amount desc
$$;
grant execute on function public.visitor_fees_on(text, date) to anon, authenticated;

-- ---------- 5. comments on photos ----------
create table if not exists public.photo_comments (
  id         uuid primary key default gen_random_uuid(),
  photo_id   uuid not null references public.photos(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body       text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists photo_comments_photo on public.photo_comments(photo_id, created_at);
alter table public.photo_comments enable row level security;
-- You can read and add comments on any photo you can see.
drop policy if exists photo_comments_read on public.photo_comments;
create policy photo_comments_read on public.photo_comments for select using (
  exists (select 1 from public.photos p where p.id = photo_id and public.can_see_photo(p.user_id, p.visibility)));
drop policy if exists photo_comments_insert on public.photo_comments;
create policy photo_comments_insert on public.photo_comments for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.photos p where p.id = photo_id and public.can_see_photo(p.user_id, p.visibility)));
-- You can delete your own comments, and any comment on your own photo.
drop policy if exists photo_comments_delete on public.photo_comments;
create policy photo_comments_delete on public.photo_comments for delete to authenticated using (
  user_id = auth.uid() or exists (select 1 from public.photos p where p.id = photo_id and p.user_id = auth.uid()));
grant select on public.photo_comments to anon, authenticated;
grant insert, delete on public.photo_comments to authenticated;

-- ---------- 6. Top 100 stars ----------
-- The Top 100 is the live list once it launches; before that, the provisional list, and only
-- once it has 100 courses. Level 1: played more than 50 of them. Level 2: played all 100.
create or replace function public.top100_ids() returns setof text
language sql stable security definer set search_path = public as $$
  with launched as (
    select (select count(*) from public.world_rankings) >= (select launch_courses from public.ranking_config limit 1) as yes),
  cfg as (select min_golfers as m from public.ranking_config limit 1),
  s   as (select course_id, avg(score) as r, count(*) as v from public.pin_scores group by course_id),
  g   as (select coalesce(avg(score), 6) as c from public.pin_scores),
  prov as (select s.course_id from s cross join g cross join cfg
           order by (s.v::numeric / (s.v + cfg.m)) * s.r + (cfg.m::numeric / (s.v + cfg.m)) * g.c desc limit 100),
  live as (select course_id from public.world_rankings order by world_rank limit 100),
  pick as (select course_id from live where (select yes from launched)
           union all select course_id from prov where not (select yes from launched))
  select course_id from pick where (select count(*) from pick) >= 100
$$;
revoke execute on function public.top100_ids() from public;
grant execute on function public.top100_ids() to anon, authenticated;

create or replace function public.top100_stars(p_users uuid[])
returns table (user_id uuid, played integer, level integer)
language sql stable security definer set search_path = public as $$
  with t as (select x.course_id from public.top100_ids() as x(course_id)),
       n as (select count(*) as total from t),
       c as (select p.user_id, count(*)::int as played from public.pins p join t on t.course_id = p.course_id
             where p.user_id = any(p_users) group by p.user_id)
  select c.user_id, c.played,
    case when n.total >= 100 and c.played >= n.total then 2 when n.total >= 100 and c.played > 50 then 1 else 0 end
  from c cross join n
$$;
revoke execute on function public.top100_stars(uuid[]) from public;
grant execute on function public.top100_stars(uuid[]) to anon, authenticated;

-- ---------- 7. weekly Top 100 snapshots (for "biggest movers" later) ----------
create table if not exists public.ranking_snapshots (
  taken_on   date not null default current_date,
  course_id  text not null references public.courses(id) on delete cascade,
  rank       integer not null,
  score      numeric(5,2) not null,
  golfers    integer not null,
  primary key (taken_on, course_id)
);
alter table public.ranking_snapshots enable row level security;
drop policy if exists ranking_snapshots_read on public.ranking_snapshots;
create policy ranking_snapshots_read on public.ranking_snapshots for select using (true);
grant select on public.ranking_snapshots to anon, authenticated;

create or replace function public.take_ranking_snapshot() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with cfg as (select min_golfers as m from public.ranking_config limit 1),
       s   as (select course_id, avg(score) as r, count(*) as v from public.pin_scores group by course_id),
       g   as (select coalesce(avg(score), 6) as c from public.pin_scores),
       w   as (select s.course_id, s.v, (s.v::numeric / (s.v + cfg.m)) * s.r + (cfg.m::numeric / (s.v + cfg.m)) * g.c as wr from s cross join g cross join cfg)
  insert into public.ranking_snapshots(taken_on, course_id, rank, score, golfers)
  select current_date, course_id, rank() over (order by wr desc), round(wr::numeric, 2), v from w
  on conflict (taken_on, course_id) do update set rank = excluded.rank, score = excluded.score, golfers = excluded.golfers;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.take_ranking_snapshot() from public, anon, authenticated;

-- Every Monday at 03:00 UTC, where pg_cron is available (Database → Extensions → pg_cron).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('pinned-weekly-snapshot', '0 3 * * 1', 'select public.take_ranking_snapshot()');
  end if;
end $$;

-- ---------- 8. course feed (movers and club posts, filled in later) ----------
-- Posts in the Course feed. Written by us (dashboard or a scheduled job) for now:
--   kind 'mover' : a course that rose or fell sharply (from ranking_snapshots)
--   kind 'club'  : a paid or partner post from a club (course changes, open days)
--   kind 'news'  : anything else, e.g. a course renovation or a big event hosted
-- Only published posts inside their window are readable. Nobody can write from the app.
create table if not exists public.feed_posts (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('mover','club','news')),
  course_id    text references public.courses(id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 140),
  body         text check (char_length(body) <= 2000),
  image_url    text,
  link_url     text,
  sponsor      text,                 -- club name shown as "Sponsored by …" on paid posts
  rank_from    integer,              -- movers: rank at the start of the period
  rank_to      integer,              -- movers: rank at the end
  period_days  integer,
  published    boolean not null default false,
  starts_at    timestamptz not null default now(),
  ends_at      timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists feed_posts_live on public.feed_posts(starts_at desc) where published;
alter table public.feed_posts enable row level security;
drop policy if exists feed_posts_read on public.feed_posts;
create policy feed_posts_read on public.feed_posts for select using (published and starts_at <= now() and (ends_at is null or ends_at > now()));
grant select on public.feed_posts to anon, authenticated;

notify pgrst, 'reload schema';
