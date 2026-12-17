-- pinned: anonymous comments. A golfer can post a comment under a golf name such as "Fairway Heron".
-- The name is random (not worked out from the user id, so it can't be reversed), kept the same for
-- that golfer within one review's thread, and different on every other review. The real author is
-- still stored, for deleting your own comment, rate limits and moderation, but no one can read it.
alter table public.review_comments add column if not exists alias text check (char_length(alias) <= 40);

create table if not exists public.comment_aliases (
  user_id     uuid not null references auth.users(id) on delete cascade,
  review_user uuid not null,
  course_id   text not null,
  alias       text not null,
  primary key (user_id, review_user, course_id),
  unique (review_user, course_id, alias)
);
alter table public.comment_aliases enable row level security;
revoke all on public.comment_aliases from anon, authenticated;

-- Nobody reads who wrote a comment straight from the table any more: everything goes through the functions below.
revoke select on public.review_comments from anon, authenticated;
grant select (id, review_user, course_id, parent_id, body, hidden, created_at, alias) on public.review_comments to anon, authenticated;

create or replace function public.comment_alias(p_user uuid, p_review_user uuid, p_course text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  a text[] := array['Links','Fairway','Bunker','Dogleg','Birdie','Eagle','Albatross','Mulligan','Niblick','Mashie','Brassie','Gorse',
                    'Heather','Pot Bunker','Back Nine','Tee Box','Pin High','Sandy','Duffer','Approach','Bump and Run','Back Spin','Hickory','Marram','Sea Breeze'];
  b text[] := array['Viper','Heron','Fox','Hare','Kestrel','Badger','Otter','Osprey','Stag','Raven','Lynx','Falcon','Curlew','Plover','Wren',
                    'Gannet','Puffin','Merlin','Buzzard','Lapwing','Owl','Pike','Adder','Swift','Kite'];
  got text; tries int := 0;
begin
  select alias into got from public.comment_aliases where user_id = p_user and review_user = p_review_user and course_id = p_course;
  if got is not null then return got; end if;
  loop
    got := a[1 + floor(random() * array_length(a, 1))::int] || ' ' || b[1 + floor(random() * array_length(b, 1))::int];
    tries := tries + 1;
    if tries > 20 then got := got || ' ' || (2 + floor(random() * 98))::int; end if;
    begin
      insert into public.comment_aliases values (p_user, p_review_user, p_course, got);
      return got;
    exception when unique_violation then
      select alias into got from public.comment_aliases where user_id = p_user and review_user = p_review_user and course_id = p_course;
      if got is not null then return got; end if;
    end;
  end loop;
end $$;
revoke execute on function public.comment_alias(uuid, uuid, text) from public, anon, authenticated;

drop function if exists public.add_comment(uuid, text, text, uuid);
create or replace function public.add_comment(p_review_user uuid, p_course text, p_body text, p_parent uuid default null, p_anonymous boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); new_id uuid; par record;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if not public.review_visible(p_review_user, p_course) then raise exception 'review not found' using errcode = 'P0002'; end if;
  if char_length(trim(coalesce(p_body, ''))) not between 1 and 1000 then raise exception 'comments are 1 to 1000 characters' using errcode = '22023'; end if;
  if (select count(*) from public.review_comments where user_id = me and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'slow down: too many comments in the last hour' using errcode = '54000';
  end if;
  if p_parent is not null then
    select * into par from public.review_comments where id = p_parent;
    if not found or par.review_user <> p_review_user or par.course_id <> p_course or par.hidden then
      raise exception 'that comment is gone' using errcode = 'P0002';
    end if;
    p_parent := coalesce(par.parent_id, par.id);
  end if;
  insert into public.review_comments(review_user, course_id, parent_id, user_id, body, alias)
    values (p_review_user, p_course, p_parent, me, trim(p_body),
            case when coalesce(p_anonymous, false) then public.comment_alias(me, p_review_user, p_course) end)
    returning id into new_id;
  return new_id;
end $$;

-- The thread hides the author of anonymous comments from everyone but the author.
drop function if exists public.review_thread(uuid, text);
create or replace function public.review_thread(p_review_user uuid, p_course text)
returns table (id uuid, parent_id uuid, user_id uuid, body text, hidden boolean, created_at timestamptz, likes int, liked boolean, mine boolean, alias text)
language sql stable security definer set search_path = public as $$
  select c.id, c.parent_id,
    case when c.alias is not null and c.user_id is distinct from auth.uid() then null else c.user_id end,
    case when c.hidden and c.user_id is distinct from auth.uid() and p_review_user is distinct from auth.uid() then null else c.body end,
    c.hidden, c.created_at,
    (select count(*)::int from public.comment_likes l where l.comment_id = c.id),
    exists (select 1 from public.comment_likes l where l.comment_id = c.id and l.user_id = auth.uid()),
    c.user_id = auth.uid(), c.alias
  from public.review_comments c
  where c.review_user = p_review_user and c.course_id = p_course and public.review_visible(p_review_user, p_course)
  order by c.created_at
$$;

drop function if exists public.my_comment_notices();
create or replace function public.my_comment_notices()
returns table (id uuid, review_user uuid, course_id text, user_id uuid, body text, created_at timestamptz, kind text, alias text)
language sql stable security definer set search_path = public as $$
  select c.id, c.review_user, c.course_id, case when c.alias is null then c.user_id end, c.body, c.created_at,
    case when c.review_user = auth.uid() and c.parent_id is null then 'comment' else 'reply' end, c.alias
  from public.review_comments c
  where auth.uid() is not null and c.user_id <> auth.uid() and not c.hidden and c.created_at > now() - interval '30 days'
    and (c.review_user = auth.uid()
         or exists (select 1 from public.review_comments p where p.id = c.parent_id and p.user_id = auth.uid())
         or exists (select 1 from public.review_comments s where s.parent_id = c.parent_id and s.user_id = auth.uid() and s.created_at < c.created_at))
  order by c.created_at desc limit 40
$$;

revoke all on function public.add_comment(uuid, text, text, uuid, boolean), public.my_comment_notices() from public, anon;
grant execute on function public.add_comment(uuid, text, text, uuid, boolean), public.my_comment_notices() to authenticated;
revoke all on function public.review_thread(uuid, text) from public;
grant execute on function public.review_thread(uuid, text) to anon, authenticated;

-- Provisional Top 100 for the map before launch: the same weighted score as the real list, but any
-- course with at least one golfer counts. Signed-in golfers only; aggregates only.
create or replace function public.provisional_rankings()
returns table (course_id text, score numeric, golfers integer, world_rank integer)
language sql stable security definer set search_path = public as $$
  with cfg as (select min_golfers as m from public.ranking_config limit 1),
       s   as (select course_id, avg(score) as r, count(*) as v from public.pin_scores group by course_id),
       g   as (select coalesce(avg(score), 6) as c from public.pin_scores),
       w   as (select s.course_id, s.v, (s.v::numeric / (s.v + cfg.m)) * s.r + (cfg.m::numeric / (s.v + cfg.m)) * g.c as wr from s cross join g cross join cfg)
  select w.course_id, round(w.wr::numeric, 2), w.v::int, (rank() over (order by w.wr desc))::int
  from w where auth.uid() is not null order by w.wr desc limit 100
$$;
revoke execute on function public.provisional_rankings() from public, anon;
grant execute on function public.provisional_rankings() to authenticated;

-- One course as other golfers see it: how many have pinned it, their average, and its place in the
-- provisional list (every pinned course counts). Signed-in golfers only; aggregates only.
create or replace function public.course_community(p_course text)
returns table (golfers integer, mean_score numeric, score numeric, provisional_rank integer, ranked_courses integer)
language sql stable security definer set search_path = public as $$
  with cfg as (select min_golfers as m from public.ranking_config limit 1),
       s   as (select course_id, avg(score) as r, count(*) as v from public.pin_scores group by course_id),
       g   as (select coalesce(avg(score), 6) as c from public.pin_scores),
       w   as (select s.course_id, s.r, s.v, (s.v::numeric / (s.v + cfg.m)) * s.r + (cfg.m::numeric / (s.v + cfg.m)) * g.c as wr from s cross join g cross join cfg),
       k   as (select w.*, rank() over (order by w.wr desc) as rk, count(*) over () as n from w)
  select k.v::int, round(k.r::numeric, 1), round(k.wr::numeric, 2), k.rk::int, k.n::int
  from k where k.course_id = p_course and auth.uid() is not null
$$;
revoke execute on function public.course_community(text) from public, anon;
grant execute on function public.course_community(text) to authenticated;
