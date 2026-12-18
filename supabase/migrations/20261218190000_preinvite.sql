-- pinned: pre-invite changes. Safe to run more than once.
--  * The day you played can be just a year, or a month and a year
--  * Where new golfers heard about pinned, and who invited them (private to us)
--  * Invite links that make you and your playing partner friends straight away
--  * Golfers who aren't members of a club
--  * Leaderboards: most of a country's or county's top courses played, and most countries.
--    Golfers choose whether they appear on the public ones; friends and groups always see each other.

-- ---------- 1. how exact the day you played is ----------
-- 'day' (the default), 'month' (stored as the 1st of that month) or 'year' (stored as 1 January).
alter table public.pins add column if not exists played_precision text not null default 'day'
  check (played_precision in ('day', 'month', 'year'));
alter table public.rounds add column if not exists played_precision text not null default 'day'
  check (played_precision in ('day', 'month', 'year'));

-- Same as before, with played_precision added at the end.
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
  row_number() over (partition by user_id order by band_order, position) as rank,
  played_precision
from b;

-- ---------- 2. profiles: no club, and leaderboards ----------
alter table public.profiles add column if not exists no_club boolean not null default false;
alter table public.profiles add column if not exists on_leaderboards boolean not null default false;
grant update (username, display_name, bio, avatar_path, home_course, handicap, no_club, on_leaderboards) on public.profiles to authenticated;

-- ---------- 3. where golfers heard about pinned ----------
-- Only the golfer can read their own row; we read the rest with the service role.
create table if not exists public.signup_sources (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  heard_from  text check (char_length(heard_from) <= 120),
  referred_by uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.signup_sources enable row level security;
drop policy if exists signup_sources_own on public.signup_sources;
create policy signup_sources_own on public.signup_sources for select to authenticated using (user_id = auth.uid());
grant select on public.signup_sources to authenticated;

-- The app sends heard_from in the sign-up details.
create or replace function public.record_signup_source() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.signup_sources (user_id, heard_from)
  values (new.id, left(nullif(trim(new.raw_user_meta_data->>'heard_from'), ''), 120))
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_source on auth.users;
create trigger on_auth_user_source after insert on auth.users
  for each row execute function public.record_signup_source();

-- ---------- 4. invite links ----------
-- Each golfer has a private code that goes in their invite link (…/golfer/<username>?invite=<code>).
-- Opening it and accepting makes the two of you friends at once, with no request to approve.
create table if not exists public.invite_codes (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  code       text not null unique check (code ~ '^[a-z0-9]{12}$'),
  created_at timestamptz not null default now()
);
alter table public.invite_codes enable row level security;
drop policy if exists invite_codes_own on public.invite_codes;
create policy invite_codes_own on public.invite_codes for select to authenticated using (user_id = auth.uid());
grant select on public.invite_codes to authenticated;

create or replace function public.my_invite_code() returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c text;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select code into c from public.invite_codes where user_id = me;
  if c is null then
    loop
      c := substr(md5(random()::text || clock_timestamp()::text || me::text), 1, 12);
      begin
        insert into public.invite_codes (user_id, code) values (me, c);
        exit;
      exception when unique_violation then
        select code into c from public.invite_codes where user_id = me;
        exit when c is not null;
      end;
    end loop;
  end if;
  return c;
end $$;
revoke execute on function public.my_invite_code() from public, anon;
grant execute on function public.my_invite_code() to authenticated;

-- Returns the inviter's username, or null if the code isn't known.
create or replace function public.accept_invite(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); them uuid; uname text;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select user_id into them from public.invite_codes where code = lower(trim(p_code));
  if them is null or them = me then return null; end if;
  delete from public.friendships where (requester = me and addressee = them) or (requester = them and addressee = me);
  insert into public.friendships (requester, addressee, status, responded_at) values (them, me, 'accepted', now());
  insert into public.signup_sources (user_id, referred_by, heard_from) values (me, them, 'Invited by a friend')
  on conflict (user_id) do update set referred_by = coalesce(public.signup_sources.referred_by, excluded.referred_by);
  select username into uname from public.profiles where id = them;
  return uname;
end $$;
revoke execute on function public.accept_invite(text) from public, anon;
grant execute on function public.accept_invite(text) to authenticated;

-- ---------- 5. leaderboards ----------
-- p_kind 'top' : most of the top 100 courses in p_country (and p_region, a county, if given), ranked
--                the same fair way as the Top 100 among the courses golfers have pinned there.
-- p_kind 'countries': most countries played.
-- Who: a group's members (p_group, members only), you and your friends (p_friends), or else
-- everyone who has chosen to appear on the public leaderboards.
-- Returns the top 10 (ties share a place) and, if you're further down, your own row.
create or replace function public.leaderboard(p_kind text, p_country text default null, p_region text default null,
  p_group uuid default null, p_friends boolean default false)
returns table (user_id uuid, username text, display_name text, avatar_path text, played int, total int, place int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if p_kind not in ('top', 'countries') then raise exception 'unknown leaderboard' using errcode = '22023'; end if;
  if p_kind = 'top' and p_country is null then raise exception 'choose a country' using errcode = '22023'; end if;
  if p_group is not null and not public.is_group_member(p_group, me) then raise exception 'members only' using errcode = '42501'; end if;
  return query
  with who as (
    select gm.user_id from public.group_members gm where p_group is not null and gm.group_id = p_group
    union select me where p_group is null and p_friends
    union select case when f.requester = me then f.addressee else f.requester end from public.friendships f
      where p_group is null and p_friends and f.status = 'accepted' and (f.requester = me or f.addressee = me)
    union select pr.id from public.profiles pr where p_group is null and not p_friends and pr.on_leaderboards
  ),
  cfg as (select min_golfers as m from public.ranking_config limit 1),
  g as (select coalesce(avg(score), 6) as c from public.pin_scores),
  s as (select ps.course_id, avg(ps.score) as r, count(*) as v from public.pin_scores ps
        join public.courses c on c.id = ps.course_id
        where p_kind = 'top' and c.country = p_country and (p_region is null or c.region = p_region)
        group by ps.course_id),
  ranked as (select s.course_id from s cross join cfg cross join g
             order by (s.v::numeric / (s.v + cfg.m)) * s.r + (cfg.m::numeric / (s.v + cfg.m)) * g.c desc, s.course_id
             limit 100),
  counts as (
    select p.user_id, (case when p_kind = 'countries' then count(distinct c.country) else count(*) end)::int as n
    from public.pins p join who on who.user_id = p.user_id join public.courses c on c.id = p.course_id
    where (p_kind = 'countries' and c.country is not null) or (p_kind = 'top' and p.course_id in (select course_id from ranked))
    group by p.user_id
  ),
  placed as (select counts.user_id, counts.n, (rank() over (order by counts.n desc))::int as pl from counts where counts.n > 0),
  tot as (select case when p_kind = 'top' then (select count(*) from ranked)::int end as t)
  select pr.id, pr.username, pr.display_name, pr.avatar_path, placed.n, tot.t, placed.pl
  from placed join public.profiles pr on pr.id = placed.user_id cross join tot
  where placed.pl <= 10 or placed.user_id = me
  order by placed.pl, pr.username
  limit 25;
end $$;
revoke execute on function public.leaderboard(text, text, text, uuid, boolean) from public, anon;
grant execute on function public.leaderboard(text, text, text, uuid, boolean) to authenticated;
