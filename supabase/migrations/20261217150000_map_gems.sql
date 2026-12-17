-- pinned: map positions for courses, green fees on pins, and hidden gems
-- Safe to run more than once.

-- ---------- courses: where they are ----------
alter table public.courses add column if not exists lat double precision check (lat between -90 and 90);
alter table public.courses add column if not exists lon double precision check (lon between -180 and 180);
alter table public.courses add column if not exists holes smallint check (holes between 1 and 72);
alter table public.courses add column if not exists par smallint check (par between 20 and 90);
alter table public.courses add column if not exists website text check (website is null or website ~ '^https?://');
alter table public.courses add column if not exists osm_url text check (osm_url is null or osm_url ~ '^https://www\.openstreetmap\.org/');
-- golfers adding their own course can drop a location too
grant insert (id, name, place, country, type, is_custom, verified, created_by, lat, lon) on public.courses to authenticated;

-- ---------- pins: what you paid ----------
-- Optional green fee in pounds for the round you pinned. Feeds "best value" in hidden gems.
alter table public.pins add column if not exists green_fee integer check (green_fee between 0 and 5000);

-- Keep the fee when a course is re-pinned (pin_course removes and re-adds the row).
create or replace function public.pin_course(
  p_course text, p_band public.pin_band, p_position integer, p_played_on date default null)
returns void
language plpgsql security invoker set search_path = public as $$
declare me uuid := auth.uid(); n integer; keep_played date; keep_fee integer;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select played_on, green_fee into keep_played, keep_fee from public.pins where user_id = me and course_id = p_course;
  perform public.unpin_course(p_course);
  select count(*) into n from public.pins where user_id = me and band = p_band;
  if p_position is null or p_position < 0 or p_position > n then
    raise exception 'position must be between 0 and %', n using errcode = '22023';
  end if;
  update public.pins set position = position + 1
   where user_id = me and band = p_band and position >= p_position;
  insert into public.pins (user_id, course_id, band, position, played_on, green_fee)
  values (me, p_course, p_band, p_position, coalesce(p_played_on, keep_played), keep_fee);
end $$;

-- ---------- hidden gems ----------
-- Same IMDb-style weighting as the Top 100, with a lower bar to get in:
--   gems_min_golfers  golfers a course needs before it can be a gem (also the weight m)
--   gems_max_golfers  above this many golfers a course is no longer "hidden"
alter table public.ranking_config add column if not exists gems_min_golfers integer not null default 3 check (gems_min_golfers >= 1);
alter table public.ranking_config add column if not exists gems_max_golfers integer not null default 30 check (gems_max_golfers >= 1);

create or replace view public.hidden_gems with (security_invoker = true) as
with cfg as (select gems_min_golfers as m, gems_max_golfers as mx from public.ranking_config),
     s as (
       select p.course_id, avg(ps.score) as r, count(*) as v,
              percentile_cont(0.5) within group (order by p.green_fee) filter (where p.green_fee is not null) as fee,
              count(p.green_fee) as fee_reports
       from public.pins p join public.pin_scores ps on ps.user_id = p.user_id and ps.course_id = p.course_id
       group by p.course_id),
     g as (select coalesce(avg(score), 6) as c from public.pin_scores),
     w as (select s.*, g.c, cfg.mx, (s.v::numeric / (s.v + cfg.m)) * s.r + (cfg.m::numeric / (s.v + cfg.m)) * g.c as wr
           from s cross join g cross join cfg where s.v >= cfg.m)
select w.course_id, c.name, c.place, c.country, c.type,
  round(w.wr::numeric, 2) as score,
  round(w.r::numeric, 2) as mean_score,
  w.v as golfers,
  round(w.fee)::integer as median_fee,
  w.fee_reports,
  w.v <= w.mx as hidden,
  -- better than the average course and the cheapest per point of score
  case when w.fee is not null and w.fee > 0 and w.wr >= w.c then round((w.wr / w.fee * 100)::numeric, 2) end as points_per_100
from w join public.courses c on c.id = w.course_id;

grant select on public.hidden_gems to anon, authenticated;
