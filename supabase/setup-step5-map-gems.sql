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
-- pinned: every golf course in the UK and Ireland, with map positions.
-- Course data (c) OpenStreetMap contributors, Open Database License (ODbL),
-- via github.com/sbeppuz/golf-course-directory (snapshot 10 Nov 2026). Safe to run more than once.

update public.courses c set lat = v.lat, lon = v.lon, holes = coalesce(c.holes, v.holes), par = coalesce(c.par, v.par),
  website = coalesce(c.website, v.website), osm_url = coalesce(c.osm_url, v.osm_url)
from (values
('st-andrews-old',56.351827,-2.814267,18,72,'http://www.standrews.org.uk/Play/Courses/Old-Course','https://www.openstreetmap.org/way/1019045811'),
('royal-county-down',54.223266,-5.875831,null,null,null,'https://www.openstreetmap.org/way/78134737'),
('muirfield',56.045774,-2.821829,18,70,'https://www.muirfield.org.uk','https://www.openstreetmap.org/way/101336384'),
('carnoustie',56.493552,-2.727197,18,72,null,'https://www.openstreetmap.org/way/1459805268'),
('turnberry-ailsa',55.321919,-4.836144,null,null,'https://www.turnberry.co.uk','https://www.openstreetmap.org/way/46421398'),
('prestwick',55.508622,-4.621193,18,71,'https://www.prestwickgc.co.uk','https://www.openstreetmap.org/relation/12095589'),
('north-berwick',56.059772,-2.746481,18,71,'https://www.northberwickgolfclub.com','https://www.openstreetmap.org/way/44698834'),
('kingsbarns',56.299436,-2.641312,18,72,'https://www.kingsbarns.com','https://www.openstreetmap.org/way/636044440'),
('cruden-bay',57.406562,-1.858576,null,null,'https://www.crudenbaygolfclub.co.uk','https://www.openstreetmap.org/way/116920251'),
('royal-aberdeen',57.187722,-2.077957,36,null,'https://www.royalaberdeengolf.com','https://www.openstreetmap.org/way/6225692'),
('machrihanish',55.433076,-5.720184,null,null,'https://www.machgolf.com','https://www.openstreetmap.org/way/30391822'),
('royal-birkdale',53.624166,-3.039679,null,null,'https://www.royalbirkdale.com','https://www.openstreetmap.org/way/25720345'),
('royal-lytham',53.746088,-3.006303,18,70,'https://www.royallytham.org','https://www.openstreetmap.org/way/6084940'),
('royal-liverpool',53.382563,-3.189867,18,72,'https://www.royal-liverpool-golf.com','https://www.openstreetmap.org/way/155010530'),
('ballybunion-old',52.49617,-9.678708,null,null,null,'https://www.openstreetmap.org/relation/19920899'),
('portmarnock',53.40794,-6.120277,null,null,'https://www.portmarnockgolfclub.ie','https://www.openstreetmap.org/way/28277942'),
('european-club',52.856165,-6.068703,null,null,null,'https://www.openstreetmap.org/way/33724646'),
('old-head',51.610361,-8.53681,null,null,'https://www.oldhead.com','https://www.openstreetmap.org/way/31367056'),
('adare-manor',52.570448,-8.779002,null,null,'https://adaremanorgolfclub.com','https://www.openstreetmap.org/way/266418244'),
('sunningdale-old',51.38191,-0.634233,null,null,null,'https://www.openstreetmap.org/relation/15410213'),
('swinley-forest',51.383851,-0.688588,null,null,null,'https://www.openstreetmap.org/way/179307558'),
('walton-heath-old',51.269244,-0.236469,null,null,null,'https://www.openstreetmap.org/way/22084377'),
('woodhall-spa',53.15519,-0.205758,36,null,'https://www.woodhallspagolf.com','https://www.openstreetmap.org/node/783442816'),
('ganton',54.186391,-0.495618,18,72,'https://www.gantongolfclub.com','https://www.openstreetmap.org/way/175969330'),
('berkshire-red',51.385218,-0.713238,null,null,'https://www.theberkshire.co.uk','https://www.openstreetmap.org/relation/11971832'),
('wentworth-west',51.394794,-0.596682,null,null,null,'https://www.openstreetmap.org/way/22911115'),
('gleneagles-kings',56.279197,-3.756194,null,null,'https://www.gleneagles.com/golf','https://www.openstreetmap.org/way/269353306'),
('royal-portrush',55.2049,-6.6366,null,null,null,null),
('royal-dornoch',57.8768,-4.0262,null,null,null,null),
('lahinch-old',52.9355,-9.3485,null,null,null,null),
('royal-st-georges',51.2737,1.3718,null,null,null,null),
('royal-troon',55.53,-4.6556,null,null,null,null)
) as v(id, lat, lon, holes, par, website, osm_url) where c.id = v.id;

