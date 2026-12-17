-- pinned step 3: paste into Supabase → SQL Editor → New query, then press Run.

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
