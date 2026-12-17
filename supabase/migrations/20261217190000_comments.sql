-- pinned: likes and threaded comments on reviews, reports, and room for featured reviews.
-- Comments and likes never touch pins, so they can't move a score or a ranking.
-- Safe to run more than once.

-- ---------- likes on reviews ----------
create table if not exists public.review_likes (
  review_user uuid not null,
  course_id   text not null,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (review_user, course_id, user_id),
  foreign key (review_user, course_id) references public.reviews(user_id, course_id) on delete cascade
);

-- ---------- comments (a comment, or a reply to one: one level deep, like a news site) ----------
create table if not exists public.review_comments (
  id          uuid primary key default gen_random_uuid(),
  review_user uuid not null,
  course_id   text not null,
  parent_id   uuid references public.review_comments(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body        text not null check (char_length(trim(body)) between 1 and 1000),
  hidden      boolean not null default false,       -- hidden by reports or by the review's author
  created_at  timestamptz not null default now(),
  foreign key (review_user, course_id) references public.reviews(user_id, course_id) on delete cascade
);
create index if not exists review_comments_review_idx on public.review_comments(review_user, course_id);
create index if not exists review_comments_parent_idx on public.review_comments(parent_id);
create index if not exists review_comments_user_idx on public.review_comments(user_id, created_at);

create table if not exists public.comment_likes (
  comment_id uuid not null references public.review_comments(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create table if not exists public.comment_reports (
  comment_id uuid not null references public.review_comments(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason     text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);

-- ---------- featured reviews ----------
-- A genuine review shown first on a course page with a "Featured" label, e.g. one a club has
-- paid to promote. Set from the dashboard only (no app write access). It never affects scores.
create table if not exists public.featured_reviews (
  course_id   text primary key references public.courses(id) on delete cascade,
  review_user uuid not null,
  label       text not null default 'Featured' check (char_length(label) <= 40),
  starts_at   timestamptz not null default now(),
  ends_at     timestamptz,
  foreign key (review_user, course_id) references public.reviews(user_id, course_id) on delete cascade
);

-- ---------- who can see what ----------
create or replace function public.review_visible(u uuid, c text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.reviews r where r.user_id = u and r.course_id = c and (r.is_public or r.user_id = auth.uid()))
$$;

alter table public.review_likes enable row level security;
alter table public.review_comments enable row level security;
alter table public.comment_likes enable row level security;
alter table public.comment_reports enable row level security;
alter table public.featured_reviews enable row level security;

drop policy if exists rlikes_read on public.review_likes;
create policy rlikes_read on public.review_likes for select using (public.review_visible(review_user, course_id));
drop policy if exists rlikes_add on public.review_likes;
create policy rlikes_add on public.review_likes for insert to authenticated
  with check (user_id = auth.uid() and public.review_visible(review_user, course_id));
drop policy if exists rlikes_remove on public.review_likes;
create policy rlikes_remove on public.review_likes for delete to authenticated using (user_id = auth.uid());

drop policy if exists comments_read on public.review_comments;
create policy comments_read on public.review_comments for select
  using (public.review_visible(review_user, course_id) and (not hidden or user_id = auth.uid() or review_user = auth.uid()));
drop policy if exists comments_delete_own on public.review_comments;
create policy comments_delete_own on public.review_comments for delete to authenticated using (user_id = auth.uid());

drop policy if exists clikes_read on public.comment_likes;
create policy clikes_read on public.comment_likes for select using (true);
drop policy if exists clikes_add on public.comment_likes;
create policy clikes_add on public.comment_likes for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.review_comments c where c.id = comment_id and not c.hidden and public.review_visible(c.review_user, c.course_id)));
drop policy if exists clikes_remove on public.comment_likes;
create policy clikes_remove on public.comment_likes for delete to authenticated using (user_id = auth.uid());

drop policy if exists featured_read on public.featured_reviews;
create policy featured_read on public.featured_reviews for select using (starts_at <= now() and (ends_at is null or ends_at > now()));

grant select on public.review_likes, public.review_comments, public.comment_likes, public.featured_reviews to anon, authenticated;
grant insert, delete on public.review_likes, public.comment_likes to authenticated;
grant delete on public.review_comments to authenticated;
-- comments go in through add_comment(); reports through report_comment(): no direct writes
revoke insert, update on public.review_comments from anon, authenticated;
revoke all on public.comment_reports from anon, authenticated;

-- ---------- writing ----------
create or replace function public.add_comment(p_review_user uuid, p_course text, p_body text, p_parent uuid default null) returns uuid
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
    p_parent := coalesce(par.parent_id, par.id);  -- replies to a reply join the same thread
  end if;
  insert into public.review_comments(review_user, course_id, parent_id, user_id, body)
    values (p_review_user, p_course, p_parent, me, trim(p_body)) returning id into new_id;
  return new_id;
end $$;

-- Three reports hide a comment. The review's author can hide (or unhide) any comment on it.
create or replace function public.report_comment(p_comment uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  insert into public.comment_reports(comment_id, user_id, reason) values (p_comment, me, left(p_reason, 200)) on conflict do nothing;
  update public.review_comments set hidden = true
    where id = p_comment and (select count(*) from public.comment_reports where comment_id = p_comment) >= 3;
end $$;

create or replace function public.hide_comment(p_comment uuid, p_hidden boolean default true) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.review_comments set hidden = p_hidden where id = p_comment and review_user = auth.uid();
  if not found then raise exception 'only the review''s author can do that' using errcode = '42501'; end if;
end $$;

-- ---------- reading ----------
-- Reviews of a course with likes and comment counts, so the app can sort by engagement.
create or replace function public.course_reviews(p_course text)
returns table (user_id uuid, body text, is_public boolean, updated_at timestamptz, likes int, comments int, liked boolean, featured text)
language sql stable security invoker set search_path = public as $$
  select r.user_id, r.body, r.is_public, r.updated_at,
    (select count(*)::int from public.review_likes l where l.review_user = r.user_id and l.course_id = r.course_id),
    (select count(*)::int from public.review_comments c where c.review_user = r.user_id and c.course_id = r.course_id and not c.hidden),
    exists (select 1 from public.review_likes l where l.review_user = r.user_id and l.course_id = r.course_id and l.user_id = auth.uid()),
    (select f.label from public.featured_reviews f where f.course_id = r.course_id and f.review_user = r.user_id)
  from public.reviews r where r.course_id = p_course
  order by r.updated_at desc limit 200
$$;

-- One review's comments. Hidden ones come back with no text, so their replies still have a home.
create or replace function public.review_thread(p_review_user uuid, p_course text)
returns table (id uuid, parent_id uuid, user_id uuid, body text, hidden boolean, created_at timestamptz, likes int, liked boolean, mine boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.parent_id, c.user_id, case when c.hidden and c.user_id is distinct from auth.uid() and p_review_user is distinct from auth.uid() then null else c.body end,
    c.hidden, c.created_at,
    (select count(*)::int from public.comment_likes l where l.comment_id = c.id),
    exists (select 1 from public.comment_likes l where l.comment_id = c.id and l.user_id = auth.uid()),
    c.user_id = auth.uid()
  from public.review_comments c
  where c.review_user = p_review_user and c.course_id = p_course and public.review_visible(p_review_user, p_course)
  order by c.created_at
$$;

-- Comments on my reviews and replies to my comments, for notifications.
create or replace function public.my_comment_notices()
returns table (id uuid, review_user uuid, course_id text, user_id uuid, body text, created_at timestamptz, kind text)
language sql stable security definer set search_path = public as $$
  select c.id, c.review_user, c.course_id, c.user_id, c.body, c.created_at,
    case when c.review_user = auth.uid() and c.parent_id is null then 'comment' else 'reply' end
  from public.review_comments c
  where auth.uid() is not null and c.user_id <> auth.uid() and not c.hidden and c.created_at > now() - interval '30 days'
    and (c.review_user = auth.uid()
         or exists (select 1 from public.review_comments p where p.id = c.parent_id and p.user_id = auth.uid())
         or exists (select 1 from public.review_comments s where s.parent_id = c.parent_id and s.user_id = auth.uid() and s.created_at < c.created_at))
  order by c.created_at desc limit 40
$$;

revoke all on function public.add_comment(uuid, text, text, uuid), public.report_comment(uuid, text), public.hide_comment(uuid, boolean), public.my_comment_notices() from public, anon;
grant execute on function public.add_comment(uuid, text, text, uuid), public.report_comment(uuid, text), public.hide_comment(uuid, boolean), public.my_comment_notices() to authenticated;
grant execute on function public.course_reviews(text), public.review_thread(uuid, text), public.review_visible(uuid, text) to anon, authenticated;

-- ---------- club profiles (room for paid extras later) ----------
-- Per course: a premium flag that unlocks a club history section, an extra photo gallery
-- (files in the public course-heroes bucket under club/<course id>/) and a booking link.
-- Set from the dashboard only. Nothing here touches pins, so it can never move a ranking.
create table if not exists public.club_profiles (
  course_id   text primary key references public.courses(id) on delete cascade,
  premium     boolean not null default false,
  history     text check (char_length(history) <= 6000),
  booking_url text check (booking_url ~ '^https://'),
  updated_at  timestamptz not null default now()
);
alter table public.club_profiles enable row level security;
drop policy if exists club_read on public.club_profiles;
create policy club_read on public.club_profiles for select using (premium);
grant select on public.club_profiles to anon, authenticated;
